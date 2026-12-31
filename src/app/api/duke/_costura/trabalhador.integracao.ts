import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { AVISOS } from "@/modules/duke/avisos";
import { pausarCanal } from "@/modules/duke/services/canal";
import {
  registrarEvento,
  reservarLote,
  RESERVA_DO_LOTE_MS,
} from "@/modules/duke/services/fila";
import { revogarPareamento } from "@/modules/duke/services/pareamento";
import { FalhaDoMotor, type ItemDeEntrada } from "@/server/agente/tipos";
import { db } from "@/server/db";
import type { Transcricao } from "@/server/ia/ouvido/tipos";

import {
  canalPronto,
  evolutionDeMentira,
  motorDeRoteiro,
  pede,
  responde,
  TELEFONE_DO_DONO,
  type Fala,
} from "./integracao/duke-pronto";
import type { MidiaBaixada } from "./provedor";
import { rodadaDoDuke, TEMPO_DA_ESCUTA_MS } from "./trabalhador";

let pronto: Awaited<ReturnType<typeof canalPronto>>;
let relogio: Date;
const agora = () => relogio;
const avancar = (ms: number) => {
  relogio = new Date(relogio.getTime() + ms);
};

/** Uma mensagem do dono que já passou pela entrada, há `haMs` milissegundos. */
async function chegou(idExterno: string, texto: string, haMs = 10_000) {
  const quando = new Date(relogio.getTime() - haMs);
  const { id } = await registrarEvento({
    canalId: pronto.canal.id,
    idExterno,
    tipo: "TEXTO",
    texto,
    recebidoEm: quando,
  });
  assert.ok(id);
  await db.dukeEvento.update({ where: { id }, data: { criadoEm: quando } });
}

function bancada(
  falas: Fala[],
  envios?: Parameters<typeof evolutionDeMentira>[0],
) {
  const { motor, pedidos } = motorDeRoteiro(falas);
  const evolution = evolutionDeMentira(envios);
  const rodar = (extra: { dentroDoTeto?: () => Promise<boolean> } = {}) =>
    rodadaDoDuke({
      provedor: evolution.provedor,
      motor,
      agora,
      dentroDoTeto: async () => true,
      ...extra,
    });
  return { pedidos, evolution, rodar };
}

/** Um áudio do dono que já passou pela entrada: sem texto, esperando a escuta. */
async function chegouAudio(
  idExterno: string,
  d: { haMs?: number; encaminhado?: boolean } = {},
) {
  const quando = new Date(relogio.getTime() - (d.haMs ?? 10_000));
  const { id } = await registrarEvento({
    canalId: pronto.canal.id,
    idExterno,
    tipo: d.encaminhado ? "AUDIO_ENCAMINHADO" : "AUDIO",
    texto: null,
    recebidoEm: quando,
  });
  assert.ok(id);
  await db.dukeEvento.update({ where: { id }, data: { criadoEm: quando } });
}

const NOTA_DE_VOZ: MidiaBaixada = {
  tipo: "ok",
  bytes: new Uint8Array([79, 103, 103, 83]),
  arquivo: "audio/ogg",
};

/** Uma foto do dono que já passou pela entrada: só a legenda, se houver. */
async function chegouFoto(
  idExterno: string,
  d: { haMs?: number; legenda?: string; encaminhada?: boolean } = {},
) {
  const quando = new Date(relogio.getTime() - (d.haMs ?? 10_000));
  const { id } = await registrarEvento({
    canalId: pronto.canal.id,
    idExterno,
    tipo: d.encaminhada ? "FOTO_ENCAMINHADA" : "FOTO",
    texto: d.legenda ?? null,
    recebidoEm: quando,
  });
  assert.ok(id);
  await db.dukeEvento.update({ where: { id }, data: { criadoEm: quando } });
}

/** Os primeiros bytes de um JPG e de um PNG. Não são imagens de verdade. */
const BYTES_DO_JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const BYTES_DO_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7,
]);
const FOTO: MidiaBaixada = {
  tipo: "ok",
  bytes: BYTES_DO_JPG,
  arquivo: "image/jpeg",
};
const OUTRA_FOTO: MidiaBaixada = {
  tipo: "ok",
  bytes: BYTES_DO_PNG,
  arquivo: "image/png",
};
const JPG_EM_BASE64 = Buffer.from(BYTES_DO_JPG).toString("base64");
const PNG_EM_BASE64 = Buffer.from(BYTES_DO_PNG).toString("base64");
const ouviu = (texto: string): Transcricao => ({
  tipo: "ok",
  texto,
  modelo: "ouvido-de-teste",
  duracaoMs: 1,
});

/**
 * A bancada com ouvido: um Evolution que entrega o áudio ou a foto pedidos e
 * um ouvido que segue o roteiro. Nenhum teste fala com o Evolution nem com o
 * Google.
 */
function bancadaComOuvido(
  falas: Fala[],
  d: {
    transcricoes?: Transcricao[];
    baixados?: MidiaBaixada[];
    cronometro?: () => number;
  } = {},
) {
  const { motor, pedidos } = motorDeRoteiro(falas);
  const evolution = evolutionDeMentira();
  const baixou: { instancia: string; idMensagem: string; tipo: string }[] = [];
  const ouvidos: { tipo: string; bytes: number }[] = [];
  const transcricoes = [...(d.transcricoes ?? [])];
  const baixados = [...(d.baixados ?? [])];
  const rodar = () =>
    rodadaDoDuke({
      provedor: evolution.provedor,
      motor,
      agora,
      dentroDoTeto: async () => true,
      cronometro: d.cronometro,
      midia: async (canal, pedido) => {
        baixou.push({ instancia: canal.instancia, ...pedido });
        return (
          baixados.shift() ?? (pedido.tipo === "IMAGEM" ? FOTO : NOTA_DE_VOZ)
        );
      },
      ouvido: {
        transcrever: async (audio) => {
          ouvidos.push({ tipo: audio.tipo, bytes: audio.bytes.length });
          const proxima = transcricoes.shift();
          if (!proxima) throw new Error("o roteiro do ouvido acabou");
          return proxima;
        },
      },
    });
  return { pedidos, evolution, rodar, baixou, ouvidos };
}

const situacoes = async () =>
  (await db.dukeEvento.findMany({ orderBy: { idExterno: "asc" } })).map(
    (e) => `${e.idExterno}:${e.situacao}${e.motivo ? `:${e.motivo}` : ""}`,
  );
const saidas = async () =>
  (
    await db.dukeSaida.findMany({
      orderBy: [{ criadoEm: "asc" }, { chave: "asc" }],
    })
  ).map((s) => s.situacao);
const conversaAberta = () =>
  db.dukeConversa.findFirst({ where: { encerradaEm: null } });
const textoDoDono = (item: ItemDeEntrada | undefined) =>
  item?.tipo === "usuario" && item.partes[0].tipo === "texto"
    ? item.partes[0].texto
    : null;

beforeEach(async () => {
  pronto = await canalPronto();
  relogio = new Date("2026-11-04T18:00:00Z");
});

after(async () => {
  await db.$disconnect();
});

describe("o trabalhador: da mensagem à resposta", () => {
  test("responde ao dono no aparelho pareado, no jeito do WhatsApp, e guarda a conversa", async () => {
    const { pedidos, evolution, rodar } = bancada([
      pede("vendas_do_periodo", { de: "2026-11-03", ate: "2026-11-03" }),
      responde("Ontem a loja vendeu **R$ 0,00**."),
      responde("Anteontem também não houve vendas."),
    ]);
    await chegou("m1", "Quanto vendi ontem?");

    assert.deepEqual(await rodar(), { respondeu: true, entregues: 1 });

    // Só o aparelho pareado recebe, e o negrito chega no formato do WhatsApp.
    assert.deepEqual(evolution.enviadas, [
      { para: TELEFONE_DO_DONO, texto: "Ontem a loja vendeu *R$ 0,00*." },
    ]);
    assert.deepEqual(await situacoes(), ["m1:RESPONDIDO"]);
    assert.deepEqual(await saidas(), ["ENVIADO"]);

    // A conversa do modelo: a pergunta e tudo o que o ciclo acrescentou.
    const conversa = await conversaAberta();
    const itens = conversa?.itens as unknown as ItemDeEntrada[];
    assert.deepEqual(
      itens.map((i) => i.tipo),
      [
        "usuario",
        "saida-do-modelo",
        "resultado-de-ferramenta",
        "saida-do-modelo",
      ],
    );

    // O registro legível: pergunta, consulta e resposta, com modelo e consumo.
    const registro = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.direcao, m.tipo]),
      [
        ["ENTRADA", "TEXTO"],
        ["INTERNA", "FERRAMENTA"],
        ["SAIDA", "TEXTO"],
      ],
    );
    assert.equal(registro[0].texto, "Quanto vendi ontem?");
    assert.deepEqual(
      [registro[1].ferramenta, registro[1].ok],
      ["vendas_do_periodo", true],
    );
    assert.deepEqual(
      [
        registro[2].modelo,
        registro[2].tokensDeEntrada,
        registro[2].tokensDeSaida,
      ],
      ["modelo-de-teste", 400, 60],
    );

    // A pergunta seguinte leva o assunto inteiro ao modelo.
    avancar(60_000);
    await chegou("m2", "E anteontem?");
    await rodar();
    const ultimo = pedidos.at(-1);
    assert.equal(ultimo?.entrada.length, 5);
    assert.equal(textoDoDono(ultimo?.entrada.at(-1)), "E anteontem?");
    assert.equal(evolution.enviadas.length, 2);
  });

  test("mensagens seguidas viram uma pergunta só, depois de 4 segundos de silêncio", async () => {
    const { pedidos, evolution, rodar } = bancada([
      responde("Respondi as duas."),
    ]);
    await chegou("m1", "Quanto vendi ontem?", 10_000);
    await chegou("m2", "e qual foi o ticket?", 2_000);

    // A última chegou há 2 segundos: ainda pode vir mais.
    assert.deepEqual(await rodar(), { respondeu: false, entregues: 0 });
    assert.equal(pedidos.length, 0);

    avancar(3_000);
    await rodar();
    assert.equal(pedidos.length, 1);
    assert.equal(
      textoDoDono(pedidos[0].entrada.at(-1)),
      "Quanto vendi ontem?\ne qual foi o ticket?",
    );
    assert.equal(evolution.enviadas.length, 1);
    assert.deepEqual(await situacoes(), ["m1:RESPONDIDO", "m2:RESPONDIDO"]);
  });

  test("'novo assunto' recomeça a conversa sem chamar o modelo", async () => {
    const { pedidos, evolution, rodar } = bancada([responde("Vendeu bem.")]);
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();
    const primeira = await conversaAberta();

    avancar(60_000);
    await chegou("m2", "Novo assunto");
    await rodar();

    assert.equal(pedidos.length, 1);
    assert.equal(evolution.enviadas.at(-1)?.texto, AVISOS.novoAssunto);
    const segunda = await conversaAberta();
    assert.notEqual(segunda?.id, primeira?.id);
    assert.deepEqual(segunda?.itens, []);
    const encerrada = await db.dukeConversa.findUniqueOrThrow({
      where: { id: primeira?.id },
    });
    assert.equal(encerrada.motivoDoEncerramento, "PEDIDO");
  });

  test("mensagem nova no meio da resposta: a resposta antiga não sai", async () => {
    const { pedidos, evolution, rodar } = bancada([
      // Enquanto o modelo "pensa", chega outra mensagem do dono.
      async () => {
        await chegou("m2", "na verdade, de anteontem", 0);
        return responde("Resposta para a pergunta antiga.");
      },
      responde("Resposta para as duas."),
    ]);
    await chegou("m1", "Quanto vendi ontem?");

    await rodar();
    assert.equal(evolution.enviadas.length, 0);
    assert.deepEqual(await situacoes(), ["m1:RECEBIDO", "m2:RECEBIDO"]);
    // A resposta descartada não entrou na conversa.
    assert.deepEqual((await conversaAberta())?.itens, []);

    avancar(5_000);
    await rodar();
    assert.equal(
      textoDoDono(pedidos[1].entrada.at(-1)),
      "Quanto vendi ontem?\nna verdade, de anteontem",
    );
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      ["Resposta para as duas."],
    );
    // Devolver o lote não gastou tentativa.
    assert.equal((await db.dukeEvento.findFirstOrThrow()).tentativas, 1);
  });

  test("resposta comprida sai em partes, em ordem, com 1 segundo entre elas", async () => {
    const longa = Array.from(
      { length: 300 },
      (_, i) => `Frase número ${i} da resposta do Duke.`,
    ).join(" ");
    const { evolution, rodar } = bancada([responde(longa)]);
    await chegou("m1", "Conte tudo.");

    await rodar();
    assert.equal(evolution.enviadas.length, 1);
    // Sem o intervalo, a segunda parte ainda não sai.
    await rodar();
    assert.equal(evolution.enviadas.length, 1);

    for (let i = 0; i < 6; i++) {
      avancar(1_000);
      await rodar();
    }
    assert.ok(evolution.enviadas.length >= 3);
    assert.equal(evolution.enviadas.map((e) => e.texto).join(" "), longa);
    for (const enviada of evolution.enviadas) {
      assert.ok(enviada.texto.length <= 3_500);
      assert.equal(enviada.para, TELEFONE_DO_DONO);
    }
  });
});

describe("o trabalhador: quando o Duke não deve ou não consegue responder", () => {
  test("teto de mensagens: um aviso, e silêncio até a hora virar", async () => {
    const { pedidos, evolution, rodar } = bancada([]);
    const acimaDoTeto = { dentroDoTeto: async () => false };
    await chegou("m1", "mais uma");
    await rodar(acimaDoTeto);
    avancar(60_000);
    await chegou("m2", "e mais uma");
    await rodar(acimaDoTeto);

    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.teto],
    );
    assert.deepEqual(await situacoes(), [
      "m1:IGNORADO:teto",
      "m2:IGNORADO:teto",
    ]);

    // Uma hora depois, o aviso pode sair de novo.
    avancar(60 * 60_000);
    await chegou("m3", "ainda estou aqui");
    await rodar(acimaDoTeto);
    assert.equal(evolution.enviadas.length, 2);
  });

  test("pausado depois de a mensagem entrar: ignora, sem chamar o modelo", async () => {
    const { pedidos, evolution, rodar } = bancada([]);
    await chegou("m1", "Quanto vendi ontem?");
    await pausarCanal(pronto.canal, true);
    await rodar();
    assert.equal(pedidos.length, 0);
    assert.equal(evolution.enviadas.length, 0);
    assert.deepEqual(await situacoes(), ["m1:IGNORADO:pausado"]);
  });

  test("sem aparelho pareado na hora do envio, a resposta é descartada", async () => {
    const { evolution, rodar } = bancada([responde("Vendeu bem.")]);
    await chegou("m1", "Quanto vendi ontem?");
    await revogarPareamento(pronto.canal.id, relogio);
    await rodar();
    assert.equal(evolution.enviadas.length, 0);
    assert.deepEqual(await saidas(), ["DESCARTADO"]);
  });

  test("falha do modelo vira aviso fixo e não entra na conversa do modelo", async () => {
    const { evolution, rodar } = bancada([
      new FalhaDoMotor("limite-do-plano", "429"),
    ]);
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();

    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.limiteDoPlano],
    );
    assert.deepEqual((await conversaAberta())?.itens, []);
    const registro = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.direcao, m.tipo]),
      [
        ["ENTRADA", "TEXTO"],
        ["SAIDA", "AVISO"],
      ],
    );
    assert.deepEqual(await situacoes(), ["m1:RESPONDIDO"]);
  });

  test("a queda da conexão com o ChatGPT avisa uma vez só, até voltar", async () => {
    const { pedidos, evolution, rodar } = bancada([responde("Voltei.")]);
    await db.dukeConexaoChatgpt.updateMany({
      data: { situacao: "PRECISA_ENTRAR" },
    });
    await chegou("m1", "oi");
    await rodar();
    avancar(60_000);
    await chegou("m2", "oi?");
    await rodar();

    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.conexaoCaiu],
    );
    assert.deepEqual(await situacoes(), [
      "m1:RESPONDIDO",
      "m2:IGNORADO:conexao-inativa",
    ]);

    // Com a conexão de volta, ele responde e a marca da queda é limpa.
    await db.dukeConexaoChatgpt.updateMany({ data: { situacao: "ATIVA" } });
    avancar(60_000);
    await chegou("m3", "e agora?");
    await rodar();
    assert.equal(evolution.enviadas.at(-1)?.texto, "Voltei.");
    const canal = await db.dukeCanalWhatsapp.findFirstOrThrow();
    assert.equal(canal.quedaAvisadaEm, null);
  });

  test("três falhas seguidas no mesmo evento encerram com o aviso fixo", async () => {
    const { evolution, rodar } = bancada([]);
    const quebra = {
      dentroDoTeto: async () => {
        throw new Error("defeito interno");
      },
    };
    await chegou("m1", "Quanto vendi ontem?");
    for (let i = 0; i < 3; i++) {
      await rodar(quebra);
      avancar(5_000);
    }
    assert.deepEqual(await situacoes(), ["m1:FALHOU:falhas-seguidas"]);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.falhaAoResponder],
    );
    // Depois de desistir, não tenta de novo.
    await rodar(quebra);
    assert.equal(evolution.enviadas.length, 1);
  });

  test("processo que caiu no meio: a reserva vence e a mensagem é respondida", async () => {
    const { pedidos, evolution, rodar } = bancada([responde("Aqui está.")]);
    await chegou("m1", "Quanto vendi ontem?");
    // Outra réplica reservou o lote e caiu sem terminar.
    assert.ok(await reservarLote({ dono: "replica-que-caiu", agora: relogio }));

    await rodar();
    assert.equal(pedidos.length, 0);

    avancar(RESERVA_DO_LOTE_MS + 5_000);
    await rodar();
    avancar(5_000);
    await rodar();
    assert.equal(pedidos.length, 1);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      ["Aqui está."],
    );
  });
});

describe("o trabalhador: a entrega", () => {
  test("envio incerto nunca é repetido; a conferência no Evolution resolve", async () => {
    const { evolution, rodar } = bancada(
      [responde("Vendeu bem.")],
      [{ tipo: "incerto", motivo: "tempo esgotado" }],
    );
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();
    assert.deepEqual(await saidas(), ["INCERTO"]);

    for (let i = 0; i < 4; i++) {
      avancar(61_000);
      await rodar();
    }
    // Uma tentativa de envio só; o resto foram conferências.
    assert.equal(evolution.enviadas.length, 1);
    assert.ok(evolution.consultadas.length >= 2);
    assert.deepEqual(await saidas(), ["INCERTO"]);

    evolution.estado.achar = { idMensagem: "wa-achada", enviadaEm: relogio };
    avancar(61_000);
    await rodar();
    assert.deepEqual(await saidas(), ["ENVIADO"]);
    assert.equal(evolution.enviadas.length, 1);
  });

  test("o que comprovadamente não saiu é tentado de novo depois da espera", async () => {
    const { evolution, rodar } = bancada(
      [responde("Vendeu bem.")],
      [{ tipo: "nao-chegou", motivo: "sem rede" }],
    );
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();
    assert.deepEqual(await saidas(), ["PENDENTE"]);
    await rodar();
    assert.equal(evolution.enviadas.length, 1);

    avancar(31_000);
    await rodar();
    assert.equal(evolution.enviadas.length, 2);
    assert.deepEqual(await saidas(), ["ENVIADO"]);
  });

  test("recusado pelo Evolution: falhou, sem repetir", async () => {
    const { evolution, rodar } = bancada(
      [responde("Vendeu bem.")],
      [{ tipo: "recusado", motivo: "número inválido" }],
    );
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();
    avancar(120_000);
    await rodar();
    assert.equal(evolution.enviadas.length, 1);
    assert.deepEqual(await saidas(), ["FALHOU"]);
  });

  test("sem o Evolution configurado, o envio espera e nada se perde", async () => {
    const { motor } = motorDeRoteiro([responde("Vendeu bem.")]);
    await chegou("m1", "Quanto vendi ontem?");
    await rodadaDoDuke({
      provedor: () => null,
      motor,
      agora,
      dentroDoTeto: async () => true,
    });
    assert.deepEqual(await saidas(), ["PENDENTE"]);
    assert.deepEqual(await situacoes(), ["m1:RESPONDIDO"]);
  });
});

describe("o trabalhador: o áudio", () => {
  test("a nota de voz é ouvida, vai ao modelo marcada e a resposta começa com o que foi ouvido", async () => {
    const { pedidos, evolution, rodar, baixou, ouvidos } = bancadaComOuvido(
      [responde("Ontem a loja vendeu R$ 0,00.")],
      { transcricoes: [ouviu("Quanto vendi ontem?")] },
    );
    await chegouAudio("a1");

    assert.deepEqual(await rodar(), { respondeu: true, entregues: 1 });

    // O arquivo é pedido pelo identificador da mensagem, na instância do Duke.
    assert.deepEqual(baixou, [
      { instancia: "sv-instancia-de-teste", idMensagem: "a1", tipo: "AUDIO" },
    ]);
    assert.deepEqual(ouvidos, [{ tipo: "audio/ogg", bytes: 4 }]);
    // O modelo recebe a transcrição com a marca de áudio.
    assert.equal(
      textoDoDono(pedidos[0].entrada.at(-1)),
      "[áudio] Quanto vendi ontem?",
    );
    // O dono lê primeiro o que o Duke ouviu.
    assert.deepEqual(evolution.enviadas, [
      {
        para: TELEFONE_DO_DONO,
        texto: "Ouvi: “Quanto vendi ontem?”\n\nOntem a loja vendeu R$ 0,00.",
      },
    ]);
    assert.deepEqual(await situacoes(), ["a1:RESPONDIDO"]);

    // Fica a transcrição, no evento e no registro da conversa; o arquivo, não.
    const evento = await db.dukeEvento.findFirstOrThrow();
    assert.equal(evento.texto, "Quanto vendi ontem?");
    const registro = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.direcao, m.tipo, m.texto]),
      [
        ["ENTRADA", "AUDIO", "[áudio] Quanto vendi ontem?"],
        ["SAIDA", "TEXTO", "Ontem a loja vendeu R$ 0,00."],
      ],
    );
  });

  test("texto e áudio seguidos viram uma pergunta só, na ordem em que chegaram", async () => {
    const { pedidos, evolution, rodar } = bancadaComOuvido(
      [responde("Respondi as duas.")],
      { transcricoes: [ouviu("e qual foi o ticket médio?")] },
    );
    await chegou("m1", "Quanto vendi ontem?", 10_000);
    await chegouAudio("m2", { haMs: 6_000 });

    await rodar();
    assert.equal(
      textoDoDono(pedidos[0].entrada.at(-1)),
      "Quanto vendi ontem?\n[áudio] e qual foi o ticket médio?",
    );
    assert.equal(
      evolution.enviadas[0].texto,
      "Ouvi: “e qual foi o ticket médio?”\n\nRespondi as duas.",
    );
    assert.deepEqual(await situacoes(), ["m1:RESPONDIDO", "m2:RESPONDIDO"]);
  });

  test("'novo assunto' falado recomeça a conversa sem chamar o modelo", async () => {
    const { pedidos, evolution, rodar } = bancadaComOuvido(
      [responde("Vendeu bem.")],
      { transcricoes: [ouviu("Novo assunto.")] },
    );
    await chegou("m1", "Quanto vendi ontem?");
    await rodar();
    const primeira = await conversaAberta();

    avancar(60_000);
    await chegouAudio("m2");
    await rodar();

    assert.equal(pedidos.length, 1);
    assert.equal(
      evolution.enviadas.at(-1)?.texto,
      `Ouvi: “Novo assunto.”\n\n${AVISOS.novoAssunto}`,
    );
    assert.notEqual((await conversaAberta())?.id, primeira?.id);
  });

  test("áudio encaminhado é a fala de outra pessoa: vai marcado e não recomeça o assunto", async () => {
    const { pedidos, evolution, rodar } = bancadaComOuvido(
      [responde("O áudio pede um assunto novo. O que você quer saber?")],
      { transcricoes: [ouviu("Novo assunto")] },
    );
    await chegouAudio("a1", { encaminhado: true });

    await rodar();
    assert.equal(pedidos.length, 1);
    assert.equal(
      textoDoDono(pedidos[0].entrada.at(-1)),
      "[áudio encaminhado] Novo assunto",
    );
    assert.match(
      evolution.enviadas[0].texto,
      /^Ouvi \(encaminhado\): “Novo assunto”\n\nO áudio pede/,
    );
  });

  test("a linha do que foi ouvido não repete um áudio comprido inteiro", async () => {
    const fala = "palavra ".repeat(120).trim();
    const { evolution, rodar } = bancadaComOuvido([responde("Entendi.")], {
      transcricoes: [ouviu(fala)],
    });
    await chegouAudio("a1");

    await rodar();
    const [eco, resposta] = evolution.enviadas[0].texto.split("\n\n");
    assert.equal(resposta, "Entendi.");
    assert.ok(eco.endsWith("…”"));
    assert.ok(eco.length < 420);
    // A transcrição inteira continua guardada.
    assert.equal((await db.dukeEvento.findFirstOrThrow()).texto, fala);
  });

  test("áudio que não dá para ouvir vira aviso fixo, sem chamar o modelo", async () => {
    const casos: [Parameters<typeof bancadaComOuvido>[1], string][] = [
      [
        { baixados: [{ tipo: "falha", motivo: "indisponivel" }] },
        AVISOS.audioFalhou,
      ],
      [
        { baixados: [{ tipo: "falha", motivo: "formato" }] },
        AVISOS.audioNaoAceito,
      ],
      [
        { baixados: [{ tipo: "falha", motivo: "grande-demais" }] },
        AVISOS.audioNaoAceito,
      ],
      [
        { transcricoes: [{ tipo: "falha", motivo: "limite" }] },
        AVISOS.audioFalhou,
      ],
      [
        { transcricoes: [{ tipo: "falha", motivo: "nao-configurado" }] },
        AVISOS.audioFalhou,
      ],
      [
        { transcricoes: [{ tipo: "falha", motivo: "audio-invalido" }] },
        AVISOS.audioNaoAceito,
      ],
      [
        {
          transcricoes: [
            { tipo: "vazio", modelo: "ouvido-de-teste", duracaoMs: 1 },
          ],
        },
        AVISOS.audioVazio,
      ],
      [{ transcricoes: [ouviu("...")] }, AVISOS.audioVazio],
    ];
    for (const [roteiro, aviso] of casos) {
      pronto = await canalPronto();
      const { pedidos, evolution, rodar } = bancadaComOuvido([], roteiro);
      await chegouAudio("a1");

      await rodar();
      assert.equal(pedidos.length, 0);
      assert.deepEqual(
        evolution.enviadas.map((e) => e.texto),
        [aviso],
      );
      assert.deepEqual(await situacoes(), ["a1:RESPONDIDO"]);
      // Nada foi guardado como se tivesse sido ouvido.
      assert.equal((await db.dukeEvento.findFirstOrThrow()).texto, null);
      const registro = await db.dukeMensagem.findMany({
        orderBy: { ordem: "asc" },
      });
      assert.deepEqual(
        registro.map((m) => [m.direcao, m.tipo, m.texto]),
        [
          ["ENTRADA", "AUDIO", "[áudio]"],
          ["SAIDA", "AVISO", aviso],
        ],
      );
    }
  });

  test("sem ouvido configurado, o áudio recebe o aviso e o texto continua funcionando", async () => {
    const { motor, pedidos } = motorDeRoteiro([responde("Vendeu bem.")]);
    const evolution = evolutionDeMentira();
    const rodar = () =>
      rodadaDoDuke({
        provedor: evolution.provedor,
        motor,
        agora,
        dentroDoTeto: async () => true,
      });
    await chegouAudio("a1");
    await rodar();
    assert.equal(evolution.enviadas[0].texto, AVISOS.audioFalhou);

    avancar(60_000);
    await chegou("m2", "Quanto vendi ontem?");
    await rodar();
    assert.equal(pedidos.length, 1);
    assert.equal(evolution.enviadas[1].texto, "Vendeu bem.");
  });

  test("mensagem nova no meio da resposta: o áudio já ouvido não é ouvido de novo", async () => {
    const { pedidos, evolution, rodar, baixou, ouvidos } = bancadaComOuvido(
      [
        async () => {
          await chegou("m2", "na verdade, de anteontem", 0);
          return responde("Resposta para a pergunta antiga.");
        },
        responde("Resposta para as duas."),
      ],
      { transcricoes: [ouviu("Quanto vendi ontem?")] },
    );
    await chegouAudio("m1");

    await rodar();
    assert.equal(evolution.enviadas.length, 0);
    assert.deepEqual(await situacoes(), ["m1:RECEBIDO", "m2:RECEBIDO"]);

    avancar(5_000);
    await rodar();
    // Uma escuta só: a segunda rodada usou a transcrição guardada.
    assert.equal(baixou.length, 1);
    assert.equal(ouvidos.length, 1);
    assert.equal(
      textoDoDono(pedidos[1].entrada.at(-1)),
      "[áudio] Quanto vendi ontem?\nna verdade, de anteontem",
    );
    assert.equal(
      evolution.enviadas[0].texto,
      "Ouvi: “Quanto vendi ontem?”\n\nResposta para as duas.",
    );
  });

  test("a escuta tem prazo: passou dele, o lote termina com o aviso", async () => {
    // O primeiro áudio é ouvido dentro do prazo; na vez do segundo, já passou.
    const leituras = [0, 0];
    const { pedidos, evolution, rodar, ouvidos } = bancadaComOuvido([], {
      transcricoes: [ouviu("primeira parte")],
      cronometro: () => leituras.shift() ?? TEMPO_DA_ESCUTA_MS + 1,
    });
    await chegouAudio("a1", { haMs: 12_000 });
    await chegouAudio("a2", { haMs: 8_000 });

    await rodar();
    assert.equal(ouvidos.length, 1);
    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.audioFalhou],
    );
    assert.deepEqual(await situacoes(), ["a1:RESPONDIDO", "a2:RESPONDIDO"]);
  });
});

describe("o trabalhador: a foto", () => {
  const partesDoDono = (item: ItemDeEntrada | undefined) =>
    item?.tipo === "usuario"
      ? item.partes.map((p) => (p.tipo === "texto" ? p.texto : p.mime))
      : null;
  const tudoGuardado = async () =>
    JSON.stringify([
      await db.dukeEvento.findMany(),
      await db.dukeConversa.findMany(),
      await db.dukeMensagem.findMany(),
      await db.dukeSaida.findMany(),
    ]);

  test("a foto vai ao modelo junto da legenda, só neste turno, e não fica guardada", async () => {
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido([
      responde("É uma nota de R$ 120,00."),
      responde("Como eu disse, R$ 120,00."),
    ]);
    await chegouFoto("f1", { legenda: "quanto deu essa nota?" });

    assert.deepEqual(await rodar(), { respondeu: true, entregues: 1 });

    // A imagem é pedida pelo identificador da mensagem, na instância do Duke.
    assert.deepEqual(baixou, [
      { instancia: "sv-instancia-de-teste", idMensagem: "f1", tipo: "IMAGEM" },
    ]);
    // O modelo recebe a legenda com a marca e, depois dela, a imagem.
    assert.deepEqual(pedidos[0].entrada.at(-1), {
      tipo: "usuario",
      partes: [
        { tipo: "texto", texto: "[foto] quanto deu essa nota?" },
        { tipo: "imagem", mime: "image/jpeg", base64: JPG_EM_BASE64 },
      ],
    });
    // A resposta sai sem a linha "Ouvi:": não há o que repetir de uma foto.
    assert.deepEqual(evolution.enviadas, [
      { para: TELEFONE_DO_DONO, texto: "É uma nota de R$ 120,00." },
    ]);
    assert.deepEqual(await situacoes(), ["f1:RESPONDIDO"]);

    // A foto não é guardada em tabela nenhuma: fica a marca e a legenda.
    assert.equal((await tudoGuardado()).includes(JPG_EM_BASE64), false);
    const registro = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.direcao, m.tipo, m.texto]),
      [
        ["ENTRADA", "FOTO", "[foto] quanto deu essa nota?"],
        ["SAIDA", "TEXTO", "É uma nota de R$ 120,00."],
      ],
    );

    // Na pergunta seguinte, a conversa leva a marca e a resposta — não a
    // imagem, que também não é baixada de novo.
    avancar(60_000);
    await chegou("m2", "e o total?");
    await rodar();
    const seguinte = pedidos[1].entrada;
    assert.deepEqual(seguinte[0], {
      tipo: "usuario",
      partes: [{ tipo: "texto", texto: "[foto] quanto deu essa nota?" }],
    });
    assert.equal(JSON.stringify(seguinte).includes(JPG_EM_BASE64), false);
    assert.equal(textoDoDono(seguinte.at(-1)), "e o total?");
    assert.equal(baixou.length, 1);
  });

  test("texto e fotos seguidos viram uma pergunta só, com as imagens na ordem em que chegaram", async () => {
    const { pedidos, rodar } = bancadaComOuvido([responde("Vi as duas.")], {
      baixados: [FOTO, OUTRA_FOTO],
    });
    await chegou("m1", "olha essas duas", 12_000);
    await chegouFoto("m2", { haMs: 9_000 });
    await chegouFoto("m3", { haMs: 6_000, legenda: "essa é a de ontem" });

    await rodar();
    assert.deepEqual(partesDoDono(pedidos[0].entrada.at(-1)), [
      "olha essas duas\n[foto]\n[foto] essa é a de ontem",
      "image/jpeg",
      "image/png",
    ]);
    assert.deepEqual(await situacoes(), [
      "m1:RESPONDIDO",
      "m2:RESPONDIDO",
      "m3:RESPONDIDO",
    ]);
  });

  test("foto encaminhada vai marcada, e legenda 'novo assunto' não recomeça a conversa", async () => {
    const { pedidos, evolution, rodar } = bancadaComOuvido([
      responde("É um cardápio."),
      responde("É uma foto de um balcão."),
    ]);
    await chegouFoto("f1", { legenda: "olha isso", encaminhada: true });
    await rodar();
    assert.deepEqual(partesDoDono(pedidos[0].entrada.at(-1)), [
      "[foto encaminhada] olha isso",
      "image/jpeg",
    ]);

    // Lote com foto não é só o pedido de recomeçar: a foto pede resposta.
    avancar(60_000);
    await chegouFoto("f2", { legenda: "novo assunto" });
    await rodar();
    assert.equal(pedidos.length, 2);
    assert.deepEqual(partesDoDono(pedidos[1].entrada.at(-1)), [
      "[foto] novo assunto",
      "image/jpeg",
    ]);
    assert.equal(evolution.enviadas[1].texto, "É uma foto de um balcão.");
    assert.equal(await db.dukeConversa.count(), 1);
  });

  test("áudio e foto no mesmo lote: o áudio é ouvido, a foto é vista, e a resposta começa com o que foi ouvido", async () => {
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido(
      [responde("São R$ 120,00.")],
      { transcricoes: [ouviu("quanto deu essa nota?")] },
    );
    await chegouFoto("m1", { haMs: 10_000 });
    await chegouAudio("m2", { haMs: 6_000 });

    await rodar();
    assert.deepEqual(
      baixou.map((b) => [b.idMensagem, b.tipo]),
      [
        ["m2", "AUDIO"],
        ["m1", "IMAGEM"],
      ],
    );
    assert.deepEqual(partesDoDono(pedidos[0].entrada.at(-1)), [
      "[foto]\n[áudio] quanto deu essa nota?",
      "image/jpeg",
    ]);
    assert.equal(
      evolution.enviadas[0].texto,
      "Ouvi: “quanto deu essa nota?”\n\nSão R$ 120,00.",
    );
    const [entrada] = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.equal(entrada.tipo, "FOTO");
  });

  test("áudio que não dá para ouvir encerra o lote antes de qualquer foto ser pedida", async () => {
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido([], {
      transcricoes: [{ tipo: "falha", motivo: "limite" }],
    });
    await chegouFoto("m1", { haMs: 10_000 });
    await chegouAudio("m2", { haMs: 6_000 });

    await rodar();
    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      baixou.map((b) => b.tipo),
      ["AUDIO"],
    );
    assert.equal(evolution.enviadas[0].texto, AVISOS.audioFalhou);
  });

  test("foto que não abre vira aviso fixo, sem chamar o modelo", async () => {
    const casos: [MidiaBaixada, string][] = [
      [{ tipo: "falha", motivo: "indisponivel" }, AVISOS.fotoFalhou],
      [{ tipo: "falha", motivo: "formato" }, AVISOS.fotoNaoAceita],
      [{ tipo: "falha", motivo: "grande-demais" }, AVISOS.fotoNaoAceita],
      // Bytes que não são a imagem declarada não seguem para o modelo.
      [
        { tipo: "ok", bytes: BYTES_DO_PNG, arquivo: "image/jpeg" },
        AVISOS.fotoNaoAceita,
      ],
    ];
    for (const [baixado, aviso] of casos) {
      pronto = await canalPronto();
      const { pedidos, evolution, rodar } = bancadaComOuvido([], {
        baixados: [baixado],
      });
      await chegouFoto("f1", { legenda: "confere" });

      await rodar();
      assert.equal(pedidos.length, 0);
      assert.deepEqual(
        evolution.enviadas.map((e) => e.texto),
        [aviso],
      );
      assert.deepEqual(await situacoes(), ["f1:RESPONDIDO"]);
      const registro = await db.dukeMensagem.findMany({
        orderBy: { ordem: "asc" },
      });
      assert.deepEqual(
        registro.map((m) => [m.direcao, m.tipo, m.texto]),
        [
          ["ENTRADA", "FOTO", "[foto] confere"],
          ["SAIDA", "AVISO", aviso],
        ],
      );
      // Um turno que não foi respondido não entra na conversa do modelo.
      assert.deepEqual((await conversaAberta())?.itens, []);
    }
  });

  test("mais fotos do que o Duke lê de uma vez: aviso, sem baixar nenhuma", async () => {
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido([]);
    for (let i = 1; i <= 5; i++) {
      await chegouFoto(`f${i}`, { haMs: 20_000 - i * 1_000 });
    }

    await rodar();
    assert.equal(baixou.length, 0);
    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.fotosDemais],
    );
    assert.equal(
      (await situacoes()).every((s) => s.endsWith(":RESPONDIDO")),
      true,
    );
  });

  test("no limite de fotos, todas vão ao modelo", async () => {
    const { pedidos, rodar, baixou } = bancadaComOuvido([responde("Vi.")]);
    for (let i = 1; i <= 4; i++) {
      await chegouFoto(`f${i}`, { haMs: 20_000 - i * 1_000 });
    }

    await rodar();
    assert.equal(baixou.length, 4);
    assert.deepEqual(partesDoDono(pedidos[0].entrada.at(-1)), [
      "[foto]\n[foto]\n[foto]\n[foto]",
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
    ]);
  });

  test("sem o download configurado, a foto recebe o aviso e o texto continua funcionando", async () => {
    const { pedidos, evolution, rodar } = bancada([responde("Vendeu bem.")]);
    await chegouFoto("f1");
    await rodar();
    assert.equal(evolution.enviadas[0].texto, AVISOS.fotoFalhou);

    avancar(60_000);
    await chegou("m2", "Quanto vendi ontem?");
    await rodar();
    assert.equal(pedidos.length, 1);
    assert.equal(evolution.enviadas[1].texto, "Vendeu bem.");
  });

  test("modelo que não aceita imagem: aviso próprio na foto, e o de sempre no texto", async () => {
    const recusa = () =>
      new FalhaDoMotor(
        "capacidade-nao-suportada",
        "subscription_sharing_unsupported_capability",
      );
    const { evolution, rodar } = bancadaComOuvido([recusa(), recusa()]);
    await chegouFoto("f1", { legenda: "o que é isso?" });
    await rodar();
    assert.equal(evolution.enviadas[0].texto, AVISOS.fotoNaoLida);
    // O turno que falhou não entra na conversa do modelo, nem a imagem.
    assert.deepEqual((await conversaAberta())?.itens, []);
    assert.equal((await tudoGuardado()).includes(JPG_EM_BASE64), false);
    const registro = await db.dukeMensagem.findMany({
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.direcao, m.tipo, m.texto]),
      [
        ["ENTRADA", "FOTO", "[foto] o que é isso?"],
        ["SAIDA", "AVISO", AVISOS.fotoNaoLida],
      ],
    );

    avancar(60_000);
    await chegou("m2", "Quanto vendi ontem?");
    await rodar();
    assert.equal(evolution.enviadas[1].texto, AVISOS.problemaInterno);
  });

  test("mensagem nova no meio da resposta: a foto é baixada de novo, porque não fica guardada", async () => {
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido(
      [
        async () => {
          await chegou("m2", "a de cima é a certa", 0);
          return responde("Resposta para a pergunta antiga.");
        },
        responde("Resposta para as duas."),
      ],
      { baixados: [FOTO, OUTRA_FOTO] },
    );
    await chegouFoto("m1", { legenda: "confere essa nota" });

    await rodar();
    assert.equal(evolution.enviadas.length, 0);
    assert.deepEqual(await situacoes(), ["m1:RECEBIDO", "m2:RECEBIDO"]);

    avancar(5_000);
    await rodar();
    assert.equal(baixou.length, 2);
    assert.deepEqual(partesDoDono(pedidos[1].entrada.at(-1)), [
      "[foto] confere essa nota\na de cima é a certa",
      "image/png",
    ]);
    assert.equal(evolution.enviadas[0].texto, "Resposta para as duas.");
    const guardado = await tudoGuardado();
    assert.equal(guardado.includes(JPG_EM_BASE64), false);
    assert.equal(guardado.includes(PNG_EM_BASE64), false);
  });

  test("as fotos dividem o prazo com a escuta: passou dele, o lote termina com o aviso", async () => {
    // A primeira foto é baixada dentro do prazo; na vez da segunda, já passou.
    const leituras = [0, 0];
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido([], {
      cronometro: () => leituras.shift() ?? TEMPO_DA_ESCUTA_MS + 1,
    });
    await chegouFoto("f1", { haMs: 12_000 });
    await chegouFoto("f2", { haMs: 8_000 });

    await rodar();
    assert.equal(baixou.length, 1);
    assert.equal(pedidos.length, 0);
    assert.deepEqual(
      evolution.enviadas.map((e) => e.texto),
      [AVISOS.fotoFalhou],
    );
    assert.deepEqual(await situacoes(), ["f1:RESPONDIDO", "f2:RESPONDIDO"]);
  });

  test("áudio que gasta o prazo deixa a foto sem baixar: o dono lê o que foi ouvido e o aviso", async () => {
    // Leituras do relógio: o começo, a vez do áudio (no prazo) e a da foto.
    const leituras = [0, 0];
    const { pedidos, evolution, rodar, baixou } = bancadaComOuvido([], {
      transcricoes: [ouviu("confere essa nota")],
      cronometro: () => leituras.shift() ?? TEMPO_DA_ESCUTA_MS + 1,
    });
    await chegouAudio("m1", { haMs: 10_000 });
    await chegouFoto("m2", { haMs: 6_000 });

    await rodar();
    assert.deepEqual(
      baixou.map((b) => b.tipo),
      ["AUDIO"],
    );
    assert.equal(pedidos.length, 0);
    assert.equal(
      evolution.enviadas[0].texto,
      `Ouvi: “confere essa nota”\n\n${AVISOS.fotoFalhou}`,
    );
  });

  test("o log de um turno com foto não leva legenda, imagem, resposta nem telefone", async (contexto) => {
    const linhas: string[] = [];
    for (const nivel of ["log", "info", "warn", "error"] as const) {
      contexto.mock.method(console, nivel, (...partes: unknown[]) => {
        linhas.push(partes.map(String).join(" "));
      });
    }
    // Três turnos: um respondido, um em que a foto não abre e um em que o
    // modelo recusa a imagem.
    const { rodar } = bancadaComOuvido(
      [
        responde("É uma nota de R$ 120,00."),
        new FalhaDoMotor(
          "capacidade-nao-suportada",
          "subscription_sharing_unsupported_capability",
        ),
      ],
      { baixados: [FOTO, { tipo: "falha", motivo: "formato" }, FOTO] },
    );
    for (const id of ["f1", "f2", "f3"]) {
      await chegouFoto(id, { legenda: "legenda que não pode vazar" });
      await rodar();
      avancar(60_000);
    }

    const tudo = linhas.join("\n");
    assert.match(tudo, /\[duke\] foto não lida \(download-formato\)/);
    assert.match(tudo, /capacidade-nao-suportada/);
    assert.doesNotMatch(tudo, /legenda que não pode vazar|R\$ 120,00/);
    assert.equal(tudo.includes(JPG_EM_BASE64), false);
    assert.equal(tudo.includes(TELEFONE_DO_DONO), false);
  });
});
