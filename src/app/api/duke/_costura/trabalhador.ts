import { permitirTentativa } from "@/core/auth/limites";
import { AVISOS } from "@/modules/duke/avisos";
import {
  juntarMensagens,
  pedeNovoAssunto,
  TETO_POR_HORA,
} from "@/modules/duke/schemas/assunto";
import {
  ehAudio,
  ehFoto,
  LIMITE_DE_FOTOS,
  marcaDoConteudo,
} from "@/modules/duke/schemas/entrada";
import {
  fotoParaOModelo,
  turnoDoDono,
  type FotoParaOModelo,
} from "@/modules/duke/schemas/foto";
import { canalPorId, marcarAviso } from "@/modules/duke/services/canal";
import {
  conversaParaResponder,
  encerrarConversa,
  gravarTurno,
  type RegistroDeMensagem,
} from "@/modules/duke/services/conversa";
import {
  chegouMensagemNova,
  concluirLote,
  devolverLote,
  falharLote,
  guardarTranscricao,
  recuperarVencidos,
  reservarLote,
  type EventoNaFila,
} from "@/modules/duke/services/fila";
import { aparelhoPareado } from "@/modules/duke/services/pareamento";
import {
  descartarPendentes,
  enfileirarSaida,
  incertasParaConferir,
  marcarInterrompidas,
  registrarConferencia,
  registrarEnvio,
  reservarSaida,
} from "@/modules/duke/services/saidas";
import type { ResultadoDoCiclo } from "@/server/agente/ciclo";
import type { Motor } from "@/server/agente/tipos";
import { conexaoDaOrganizacao } from "@/server/ia/chatgpt-plano/conexao";
import type { Ouvido } from "@/server/ia/ouvido/tipos";

import { atenderDono } from "./atender";
import type { MidiaDoCanal, ProvedorDoCanal } from "./provedor";

/**
 * O TRABALHADOR DO DUKE — roda dentro do processo do Tetteo, uma rodada por
 * segundo. Em cada rodada:
 *
 *   1. recupera o que ficou pelo caminho numa queda do processo;
 *   2. responde UM lote de mensagens (todas as que esperam num canal),
 *      ouvindo antes os áudios e baixando as fotos que vieram nele;
 *   3. entrega os envios pendentes ao aparelho pareado;
 *   4. confere no Evolution os envios de resultado incerto.
 *
 * A fila e as reservas moram no banco: duas réplicas, durante uma publicação,
 * não respondem nem enviam em dobro. O motor do plano só é alcançado por
 * `atenderDono`, e a resposta só vai para o aparelho pareado.
 */

export type DependenciasDoTrabalhador = {
  provedor: ProvedorDoCanal;
  /** Baixa o áudio ou a foto de uma mensagem. Sem isto, o Duke não ouve nem vê. */
  midia?: MidiaDoCanal;
  /** Transcreve o áudio. Sem isto, o Duke não ouve. */
  ouvido?: Ouvido;
  /** Só nos testes: o relógio que mede quanto a escuta e as fotos já levaram. */
  cronometro?: () => number;
  /** Só nos testes: o motor de mentira. */
  motor?: Motor;
  agora?: () => Date;
  /** Só nos testes: o teto de mensagens por hora. */
  dentroDoTeto?: (canalId: string) => Promise<boolean>;
  dono?: string;
};

const UMA_HORA_MS = 60 * 60_000;

const tetoPadrao = (canalId: string) =>
  permitirTentativa("duke-teto", canalId, TETO_POR_HORA, UMA_HORA_MS);

/**
 * Quanto a preparação de um lote pode levar, somando ouvir todos os áudios e
 * baixar todas as fotos dele. O prazo é um só: a reserva do lote precisa
 * cobrir a preparação e o ciclo.
 */
export const TEMPO_DA_ESCUTA_MS = 60_000;

/** Quanto da transcrição volta para o dono na linha "Ouvi:". */
const LIMITE_DO_ECO = 400;

const encurtar = (texto: string) =>
  texto.length > LIMITE_DO_ECO
    ? `${texto.slice(0, LIMITE_DO_ECO).trimEnd()}…`
    : texto;

type Escuta =
  | { tipo: "ok"; textos: Map<string, string> }
  | { tipo: "falha"; motivo: string; aviso: string };

/**
 * A ESCUTA — cada áudio do lote vira texto antes de o modelo ser chamado.
 *
 * O arquivo é baixado do Evolution, conferido e entregue ao ouvido; só a
 * transcrição é guardada, no próprio evento, para uma nova tentativa do lote
 * não ouvir de novo. Um áudio que não dá para ouvir encerra o lote com um
 * aviso fixo: o Duke não responde a uma parte da conversa fingindo que ouviu
 * o resto.
 */
async function ouvirAudios(
  eventos: EventoNaFila[],
  canal: { instancia: string },
  deps: DependenciasDoTrabalhador,
  inicio: number,
): Promise<Escuta> {
  const textos = new Map<string, string>();
  const cronometro = deps.cronometro ?? (() => Date.now());
  const falha = (motivo: string, aviso: string): Escuta => ({
    tipo: "falha",
    motivo,
    aviso,
  });

  for (const evento of eventos) {
    if (!ehAudio(evento.tipo)) continue;
    // Já ouvido numa tentativa anterior deste lote.
    if (evento.texto) {
      textos.set(evento.id, evento.texto);
      continue;
    }
    if (!deps.midia || !deps.ouvido) {
      return falha("sem-ouvido", AVISOS.audioFalhou);
    }
    if (cronometro() - inicio > TEMPO_DA_ESCUTA_MS) {
      return falha("tempo", AVISOS.audioFalhou);
    }

    const baixado = await deps.midia(canal, {
      idMensagem: evento.idExterno,
      tipo: "AUDIO",
    });
    if (baixado.tipo === "falha") {
      return falha(
        `download-${baixado.motivo}`,
        baixado.motivo === "indisponivel"
          ? AVISOS.audioFalhou
          : AVISOS.audioNaoAceito,
      );
    }
    const ouvido = await deps.ouvido.transcrever({
      bytes: baixado.bytes,
      tipo: baixado.arquivo,
    });
    if (ouvido.tipo === "falha") {
      return falha(
        ouvido.motivo,
        ouvido.motivo === "audio-invalido" || ouvido.motivo === "grande-demais"
          ? AVISOS.audioNaoAceito
          : AVISOS.audioFalhou,
      );
    }
    // Sem nenhuma letra ou número, não houve fala que sirva de pergunta.
    if (ouvido.tipo === "vazio" || !/[\p{L}\p{N}]/u.test(ouvido.texto)) {
      return falha("vazio", AVISOS.audioVazio);
    }
    await guardarTranscricao(evento.id, ouvido.texto);
    textos.set(evento.id, ouvido.texto);
  }
  return { tipo: "ok", textos };
}

type Vista =
  | { tipo: "ok"; fotos: FotoParaOModelo[] }
  | { tipo: "falha"; motivo: string; aviso: string };

/**
 * AS FOTOS — cada foto do lote é baixada do Evolution, conferida pelos bytes
 * e preparada para ir ao modelo junto da pergunta.
 *
 * Nada é guardado: numa nova tentativa do lote a foto é baixada de novo. Mais
 * fotos do que o Duke lê de uma vez, ou uma foto que não abre, encerram o
 * lote com um aviso fixo — como no áudio, ele não responde a uma parte
 * fingindo que viu o resto.
 */
async function verFotos(
  eventos: EventoNaFila[],
  canal: { instancia: string },
  deps: DependenciasDoTrabalhador,
  inicio: number,
): Promise<Vista> {
  const fotos: FotoParaOModelo[] = [];
  const daVez = eventos.filter((e) => ehFoto(e.tipo));
  const cronometro = deps.cronometro ?? (() => Date.now());
  const falha = (motivo: string, aviso: string): Vista => ({
    tipo: "falha",
    motivo,
    aviso,
  });

  if (daVez.length > LIMITE_DE_FOTOS) {
    return falha("fotos-demais", AVISOS.fotosDemais);
  }
  for (const evento of daVez) {
    if (!deps.midia) return falha("sem-download", AVISOS.fotoFalhou);
    if (cronometro() - inicio > TEMPO_DA_ESCUTA_MS) {
      return falha("tempo", AVISOS.fotoFalhou);
    }
    const baixada = await deps.midia(canal, {
      idMensagem: evento.idExterno,
      tipo: "IMAGEM",
    });
    if (baixada.tipo === "falha") {
      return falha(
        `download-${baixada.motivo}`,
        baixada.motivo === "indisponivel"
          ? AVISOS.fotoFalhou
          : AVISOS.fotoNaoAceita,
      );
    }
    const foto = fotoParaOModelo(baixada.bytes, baixada.arquivo);
    if (!foto) return falha("formato", AVISOS.fotoNaoAceita);
    fotos.push(foto);
  }
  return { tipo: "ok", fotos };
}

/** O registro legível do que o ciclo fez: cada consulta e a resposta. */
function registroDoCiclo(
  resultado: ResultadoDoCiclo,
  texto: string,
): RegistroDeMensagem[] {
  const consultas: RegistroDeMensagem[] = [];
  let modelo: string | undefined;
  let tokensDeEntrada = 0;
  let tokensDeSaida = 0;
  for (const passo of resultado.passos) {
    if (passo.tipo === "modelo") {
      modelo = passo.modelo;
      tokensDeEntrada += passo.entrada;
      tokensDeSaida += passo.saida;
    } else {
      consultas.push({
        direcao: "INTERNA",
        tipo: "FERRAMENTA",
        ferramenta: passo.nome,
        entrada: passo.argumentos,
        resultado: passo.resultado,
        ok: passo.ok,
        duracaoMs: passo.duracaoMs,
      });
    }
  }
  return [
    ...consultas,
    {
      direcao: "SAIDA",
      tipo: resultado.desfecho.tipo === "resposta" ? "TEXTO" : "AVISO",
      texto,
      duracaoMs: resultado.duracaoMs,
      modelo,
      tokensDeEntrada,
      tokensDeSaida,
    },
  ];
}

/** A conexão com o ChatGPT caiu? É o aviso que sai uma vez por queda. */
function ehQueda(resultado: ResultadoDoCiclo): boolean {
  const { desfecho } = resultado;
  if (desfecho.tipo === "falha") return desfecho.falha === "acesso-recusado";
  if (desfecho.tipo !== "interrompido") return false;
  const nome = desfecho.causa instanceof Error ? desfecho.causa.name : "";
  return nome === "ConexaoPrecisaEntrar" || nome === "SemConexao";
}

async function responderAoLote(
  lote: { canalId: string; eventos: EventoNaFila[] },
  deps: DependenciasDoTrabalhador,
): Promise<void> {
  const relogio = deps.agora ?? (() => new Date());
  const agora = relogio();
  const origem = `lote:${lote.eventos[0].id}`;
  const ignorar = (motivo: string) =>
    concluirLote(lote.eventos, { situacao: "IGNORADO", motivo, agora });

  const canal = await canalPorId(lote.canalId);
  if (!canal) return ignorar("sem-canal");
  if (canal.pausado) return ignorar("pausado");

  // A conexão é a do DONO do canal. Outra pessoa não herda o Duke.
  const conexao = await conexaoDaOrganizacao(canal.organizacaoId);
  if (!conexao || conexao.usuarioId !== canal.usuarioId) {
    return ignorar("sem-conexao");
  }

  // O teto de uso: um aviso por hora, e silêncio até a janela abrir.
  if (!(await (deps.dentroDoTeto ?? tetoPadrao)(canal.id))) {
    if (
      !canal.tetoAvisadoEm ||
      agora.getTime() - canal.tetoAvisadoEm.getTime() >= UMA_HORA_MS
    ) {
      await enfileirarSaida({
        canalId: canal.id,
        origem,
        texto: AVISOS.teto,
        agora,
      });
      await marcarAviso(canal.id, "tetoAvisadoEm", agora);
    }
    return ignorar("teto");
  }

  // Os áudios do lote viram texto antes de qualquer outra coisa; depois, as
  // fotos são baixadas. Um áudio que não foi ouvido já encerra o lote, então
  // nesse caso as fotos nem são pedidas.
  const inicio = (deps.cronometro ?? (() => Date.now()))();
  const escuta = await ouvirAudios(lote.eventos, canal, deps, inicio);
  const vista: Vista =
    escuta.tipo === "ok"
      ? await verFotos(lote.eventos, canal, deps, inicio)
      : { tipo: "ok", fotos: [] };
  const textoDe = (e: EventoNaFila) =>
    (
      (escuta.tipo === "ok" ? escuta.textos.get(e.id) : undefined) ??
      e.texto ??
      ""
    ).trim();
  const audios = lote.eventos.filter((e) => ehAudio(e.tipo));
  const temFoto = lote.eventos.some((e) => ehFoto(e.tipo));

  // O que o dono disse, como vai ao modelo e ao registro: o áudio leva a
  // marca que diz que aquilo é uma transcrição, e a foto, a marca que diz
  // que ali havia uma imagem, seguida da legenda.
  const pergunta = juntarMensagens(
    lote.eventos.map((e) => `${marcaDoConteudo(e.tipo)} ${textoDe(e)}`),
  );
  // O dono lê o que foi ouvido antes da resposta: é como ele percebe um
  // número ou uma data entendidos errado.
  const eco = audios
    .filter((e) => textoDe(e))
    .map(
      (e) =>
        `${e.tipo === "AUDIO_ENCAMINHADO" ? "Ouvi (encaminhado)" : "Ouvi"}: “${encurtar(textoDe(e))}”`,
    )
    .join("\n");
  const comEco = (texto: string) => (eco ? `${eco}\n\n${texto}` : texto);

  const entradaDoDono: RegistroDeMensagem = {
    direcao: "ENTRADA",
    tipo: temFoto ? "FOTO" : audios.length > 0 ? "AUDIO" : "TEXTO",
    texto: pergunta,
  };
  const responderFixo = async (conversaId: string, texto: string) => {
    await gravarTurno({
      conversaId,
      agora,
      itensNovos: [],
      mensagens: [entradaDoDono, { direcao: "SAIDA", tipo: "AVISO", texto }],
    });
    await enfileirarSaida({
      canalId: canal.id,
      conversaId,
      origem,
      texto: comEco(texto),
      agora,
    });
    await concluirLote(lote.eventos, { situacao: "RESPONDIDO", agora });
  };

  // "novo assunto" recomeça a conversa e não chama o modelo. Vale escrito ou
  // falado pelo dono; a fala de outra pessoa, encaminhada, não recomeça nada.
  // Lote com foto nunca é só o pedido de recomeçar: a foto pede resposta.
  const recomecar =
    escuta.tipo === "ok" &&
    !temFoto &&
    !audios.some((e) => e.tipo === "AUDIO_ENCAMINHADO") &&
    pedeNovoAssunto(juntarMensagens(lote.eventos.map(textoDe)));
  const { conversa } = await conversaParaResponder({
    canalId: canal.id,
    agora,
    recomecar,
  });
  if (escuta.tipo === "falha") {
    // Só o motivo, em código: nem telefone, nem conteúdo.
    console.warn(`[duke] áudio não ouvido (${escuta.motivo})`);
    return responderFixo(conversa.id, escuta.aviso);
  }
  if (vista.tipo === "falha") {
    console.warn(`[duke] foto não lida (${vista.motivo})`);
    return responderFixo(conversa.id, vista.aviso);
  }
  if (recomecar) return responderFixo(conversa.id, AVISOS.novoAssunto);

  // A imagem vai ao modelo só neste turno; na conversa fica o texto dele.
  const turno = turnoDoDono(pergunta, vista.fotos);
  const atendimento = await atenderDono({
    conexao,
    entrada: [...conversa.itens, turno.aoModelo],
    unidadePadraoId: canal.unidadePadraoId,
    motor: deps.motor,
    agora: deps.agora,
  });

  // Mensagem nova no meio da resposta invalida a resposta antiga: ela não é
  // enviada, e o lote volta para ser respondido junto com a mensagem nova.
  if (await chegouMensagemNova(canal.id)) {
    await devolverLote(lote.eventos);
    return;
  }

  if (atendimento.tipo === "recusado") {
    // A queda da conexão avisa uma vez só; depois, silêncio até voltar.
    if (atendimento.motivo === "conexao-inativa") {
      if (canal.quedaAvisadaEm) return ignorar("conexao-inativa");
      await marcarAviso(canal.id, "quedaAvisadaEm", agora);
    }
    return responderFixo(conversa.id, atendimento.aviso);
  }

  const { resultado } = atendimento;
  // Num turno com foto, a recusa de capacidade quer dizer que o modelo
  // escolhido não aceita imagem: o dono lê isso, e não "problema interno".
  const texto =
    temFoto &&
    resultado.desfecho.tipo === "falha" &&
    resultado.desfecho.falha === "capacidade-nao-suportada"
      ? AVISOS.fotoNaoLida
      : atendimento.texto;
  const fim = relogio();
  const respondeu = resultado.desfecho.tipo === "resposta";
  const queda = ehQueda(resultado);
  if (queda && canal.quedaAvisadaEm) {
    await concluirLote(lote.eventos, {
      situacao: "IGNORADO",
      motivo: "conexao-inativa",
      agora: fim,
    });
    return;
  }

  await gravarTurno({
    conversaId: conversa.id,
    agora: fim,
    // A conversa do modelo só cresce quando houve resposta: um ciclo que
    // parou no meio deixa pedidos de consulta sem par.
    itensNovos: respondeu ? [turno.guardado, ...resultado.acrescimos] : [],
    mensagens: [entradaDoDono, ...registroDoCiclo(resultado, texto)],
  });
  if (resultado.desfecho.tipo === "conversa-grande") {
    await encerrarConversa(conversa.id, "TAMANHO", fim);
  }
  if (queda) await marcarAviso(canal.id, "quedaAvisadaEm", fim);
  else if (respondeu && canal.quedaAvisadaEm) {
    await marcarAviso(canal.id, "quedaAvisadaEm", null);
  }

  await enfileirarSaida({
    canalId: canal.id,
    conversaId: conversa.id,
    origem,
    texto: comEco(texto),
    agora: fim,
  });
  await concluirLote(lote.eventos, { situacao: "RESPONDIDO", agora: fim });
}

/** Entrega os envios pendentes. As respostas só vão para o aparelho pareado. */
async function entregarSaidas(
  deps: DependenciasDoTrabalhador,
): Promise<number> {
  const relogio = deps.agora ?? (() => new Date());
  let entregues = 0;
  for (let i = 0; i < 5; i++) {
    const agora = relogio();
    const saida = await reservarSaida(agora);
    if (!saida) break;

    const [canal, aparelho] = await Promise.all([
      canalPorId(saida.canalId),
      aparelhoPareado(saida.canalId),
    ]);
    if (!canal || !aparelho) {
      await descartarPendentes(saida.canalId, "sem-aparelho");
      continue;
    }
    const provedor = deps.provedor(canal);
    if (!provedor) {
      await registrarEnvio(saida, { tipo: "nao-chegou" }, agora);
      console.warn("[duke] envio adiado: o Evolution não está configurado");
      continue;
    }

    let situacao: Awaited<ReturnType<typeof registrarEnvio>>;
    try {
      const resultado = await provedor.enviarMensagem({
        para: aparelho.telefone,
        texto: saida.texto,
      });
      situacao = await registrarEnvio(
        saida,
        resultado.tipo === "aceito"
          ? { tipo: "aceito", idMensagem: resultado.idMensagem }
          : { tipo: resultado.tipo },
        relogio(),
      );
    } catch {
      // Depois de tentar, não se sabe se saiu: incerto, nunca repetido.
      situacao = await registrarEnvio(saida, { tipo: "incerto" }, relogio());
    }
    if (situacao === "ENVIADO") entregues++;
    else console.warn(`[duke] envio não confirmado (${situacao})`);
  }
  return entregues;
}

/** Confere no Evolution os envios incertos. Não achar não prova que não saiu. */
async function conferirIncertos(
  deps: DependenciasDoTrabalhador,
): Promise<void> {
  const agora = (deps.agora ?? (() => new Date()))();
  for (const saida of await incertasParaConferir(agora)) {
    const canal = await canalPorId(saida.canalId);
    const provedor = canal ? deps.provedor(canal) : null;
    if (!provedor) continue;
    let achada: { idMensagem: string } | null = null;
    try {
      const consulta = await provedor.consultarMensagem({
        texto: saida.texto,
        desde: new Date(saida.criadoEm.getTime() - 60_000),
      });
      if (consulta.ok && consulta.valor) {
        achada = { idMensagem: consulta.valor.idMensagem };
      }
    } catch {
      achada = null;
    }
    await registrarConferencia(saida.id, achada, agora);
  }
}

export async function rodadaDoDuke(
  deps: DependenciasDoTrabalhador,
): Promise<{ respondeu: boolean; entregues: number }> {
  const agora = (deps.agora ?? (() => new Date()))();

  // 1. O que ficou pelo caminho numa queda do processo.
  for (const canalId of await recuperarVencidos(agora)) {
    await enfileirarSaida({
      canalId,
      origem: `desistencia:${agora.getTime()}`,
      texto: AVISOS.falhaAoResponder,
      agora,
    });
  }
  await marcarInterrompidas(agora);

  // 2. Um lote de mensagens.
  const lote = await reservarLote({ dono: deps.dono ?? "duke", agora });
  if (lote) {
    try {
      await responderAoLote(lote, deps);
    } catch (erro) {
      const { desistiu } = await falharLote(lote.eventos, agora);
      console.error(
        `[duke] a resposta falhou (${erro instanceof Error ? erro.name : "erro"})`,
      );
      if (desistiu) {
        await enfileirarSaida({
          canalId: lote.canalId,
          origem: `desistencia:${lote.eventos[0].id}`,
          texto: AVISOS.falhaAoResponder,
          agora,
        });
      }
    }
  }

  // 3 e 4. Os envios e a conferência dos incertos.
  const entregues = await entregarSaidas(deps);
  await conferirIncertos(deps);
  return { respondeu: lote !== null, entregues };
}

const global = globalThis as unknown as {
  trabalhadorDoDuke?: ReturnType<typeof setInterval>;
};

/**
 * Liga o trabalhador no processo. `DUKE_TRABALHADOR_ENABLED=false` desliga.
 * A marca abaixo só evita dois relógios no MESMO processo; entre réplicas,
 * quem manda são as reservas do banco.
 */
export function iniciarTrabalhadorDoDuke(
  pecas: Pick<DependenciasDoTrabalhador, "provedor" | "midia" | "ouvido">,
): void {
  if (
    process.env.DUKE_TRABALHADOR_ENABLED === "false" ||
    process.env.NODE_ENV === "test" ||
    global.trabalhadorDoDuke
  ) {
    return;
  }
  let emCurso = false;
  const bater = async () => {
    if (emCurso) return;
    emCurso = true;
    try {
      await rodadaDoDuke(pecas);
    } catch {
      console.error(
        "[duke] a rodada do trabalhador falhou; a fila foi preservada",
      );
    } finally {
      emCurso = false;
    }
  };
  global.trabalhadorDoDuke = setInterval(() => void bater(), 1_000);
  global.trabalhadorDoDuke.unref();
}
