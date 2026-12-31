import { verificarPasse } from "@/connectors/whatsapp/passe";
import {
  interpretarWebhook,
  LIMITE_DO_CORPO,
} from "@/connectors/whatsapp/webhook-evolution";
import { permitirTentativa } from "@/core/auth/limites";
import { AVISOS } from "@/modules/duke/avisos";
import {
  ehAntiga,
  ehAudio,
  triar,
  type ConteudoDaMensagem,
} from "@/modules/duke/schemas/entrada";
import { codigoNaMensagem } from "@/modules/duke/schemas/pareamento";
import {
  canalComSegredo,
  marcarWebhookVisto,
} from "@/modules/duke/services/canal";
import { registrarEvento } from "@/modules/duke/services/fila";
import {
  aparelhoPareado,
  haCodigoPendente,
  tentarParear,
} from "@/modules/duke/services/pareamento";
import { enfileirarSaida } from "@/modules/duke/services/saidas";
import {
  ChannelWebhookError,
  readChannelWebhookBody,
} from "@/server/atendimento-webhook-normalizar";

/**
 * A ENTRADA DO DUKE — o que o Evolution entrega quando chega uma mensagem no
 * número dele. As travas, NESTA ORDEM (§7.3 do desenho):
 *
 *   404  canal desconhecido
 *   401  a assinatura do Evolution não confere com o segredo deste canal
 *   429  chamadas demais
 *   415 / 413 / 400  não é JSON, passa do limite (contado na leitura), malformado
 *   422  evento que o Duke não assina
 *   403  evento de outra instância
 *   200  daqui em diante, sempre — o Evolution não deve repetir:
 *        · grupo, mensagem do próprio número, contato sem telefone ou o
 *          anúncio de um álbum de fotos: descartado
 *        · remetente que NÃO é o aparelho pareado: descartado, sem gravar nada
 *          do conteúdo e sem resposta. A única exceção é a mensagem que é um
 *          código de pareamento válido
 *        · Duke pausado: descartado, sem gravar
 *        · mensagem com mais de 15 minutos: registrada como ignorada, sem texto
 *        · identificador repetido: não gera segundo evento
 *        · vídeo, documento, figurinha, texto ou áudio grandes demais: aviso
 *          fixo
 *        · texto, áudio e foto: gravados na fila; a escuta do áudio, o
 *          download da foto e o modelo rodam depois, no trabalhador. A foto
 *          entra com a legenda; nem o áudio nem a foto são gravados
 *
 * Fica fora do login (`proxy.ts`): quem chama é o Evolution, não uma pessoa.
 * O log nunca leva telefone nem conteúdo.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const responder = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status });

const descartado = (motivo: string) =>
  responder(200, { ok: true, descartado: motivo });

/** O que não segue para a fila: o motivo registrado e o aviso fixo. */
const NAO_ENTRA: Partial<
  Record<ConteudoDaMensagem, { motivo: string; aviso: string }>
> = {
  NAO_SUPORTADO: { motivo: "tipo-nao-lido", aviso: AVISOS.tipoNaoLido },
  GRANDE_DEMAIS: { motivo: "grande-demais", aviso: AVISOS.mensagemGrande },
  AUDIO_LONGO: { motivo: "audio-longo", aviso: AVISOS.audioLongo },
};

export async function receberDoWhatsapp(
  request: Request,
  canalId: string,
  deps: { agora?: () => Date } = {},
): Promise<Response> {
  const agora = (deps.agora ?? (() => new Date()))();

  if (!UUID.test(canalId)) return responder(404, { ok: false });
  const achado = await canalComSegredo(canalId);
  if (!achado) return responder(404, { ok: false });
  const { canal, segredo } = achado;

  // 1. O segredo, antes de ler qualquer coisa do corpo.
  const passe = verificarPasse(
    request.headers.get("authorization"),
    [segredo],
    agora,
  );
  if (!passe.ok) return responder(401, { ok: false });
  if (!(await permitirTentativa("duke-webhook", canal.id, 600, 60_000))) {
    return responder(429, { ok: false });
  }

  // 2. O corpo, dentro do limite, contado na leitura.
  let texto: string;
  try {
    texto = await readChannelWebhookBody(request, LIMITE_DO_CORPO);
  } catch (erro) {
    if (erro instanceof ChannelWebhookError) {
      return responder(erro.status, { ok: false });
    }
    throw erro;
  }

  // 3. O evento, no formato esperado e da instância deste canal.
  const lido = interpretarWebhook(texto);
  if (!lido.ok) return responder(lido.status, { ok: false });
  await marcarWebhookVisto(canal.id, agora);
  if (lido.evento.tipo !== "messages.upsert") return descartado("evento");

  // 4. Nem grupo, nem o próprio número, nem contato sem telefone.
  const triagem = triar(lido.evento, canal.instancia);
  if (triagem.tipo === "descartar") {
    return triagem.motivo === "outra-instancia"
      ? responder(403, { ok: false })
      : descartado(triagem.motivo);
  }

  // 5. O aparelho pareado — ou um código de pareamento válido. Só o texto
  // puro pode ser um código: a legenda de uma foto nunca é.
  const codigo =
    triagem.conteudo === "TEXTO" ? codigoNaMensagem(triagem.texto) : null;
  if (codigo && (await haCodigoPendente(canal.id, agora))) {
    const tentativa = await tentarParear({
      canalId: canal.id,
      codigo,
      telefone: triagem.telefone,
      contato: triagem.contato,
      agora,
    });
    if (tentativa === "pareado") {
      await enfileirarSaida({
        canalId: canal.id,
        origem: `pareamento:${triagem.idExterno}`,
        texto: AVISOS.pareado,
        agora,
      });
      console.info("[duke] aparelho pareado");
      return responder(200, { ok: true, pareado: true });
    }
    // Código errado: conta a tentativa e não diz nada a quem tentou.
    return descartado("codigo");
  }
  const aparelho = await aparelhoPareado(canal.id);
  if (aparelho?.telefone !== triagem.telefone) {
    return descartado("remetente");
  }

  // 6. Pausado, o Duke não lê nem responde.
  if (canal.pausado) return descartado("pausado");

  // 7. Mensagem antiga, reenviada numa reconexão, fica só registrada.
  if (ehAntiga(triagem.recebidaEm, agora)) {
    await registrarEvento({
      canalId: canal.id,
      idExterno: triagem.idExterno,
      tipo: triagem.conteudo,
      texto: null,
      recebidoEm: triagem.recebidaEm ?? agora,
      ignorado: "antiga",
    });
    return descartado("antiga");
  }

  // O que o Duke não lê é respondido com um aviso fixo, sem modelo.
  const recusa = NAO_ENTRA[triagem.conteudo];
  if (recusa) {
    const { id, duplicado } = await registrarEvento({
      canalId: canal.id,
      idExterno: triagem.idExterno,
      tipo: triagem.conteudo,
      texto: null,
      recebidoEm: triagem.recebidaEm ?? agora,
      ignorado: recusa.motivo,
    });
    if (!duplicado && id) {
      await enfileirarSaida({
        canalId: canal.id,
        origem: `evento:${id}`,
        texto: recusa.aviso,
        agora,
      });
    }
    return responder(200, { ok: true, duplicado });
  }

  // 8. Identificador novo: repetição não gera segundo evento. O áudio entra
  // sem texto: quem ouve é o trabalhador, e só a transcrição fica guardada.
  // A foto entra só com a legenda: o arquivo é baixado na hora de responder.
  const { duplicado } = await registrarEvento({
    canalId: canal.id,
    idExterno: triagem.idExterno,
    tipo: triagem.conteudo,
    texto: ehAudio(triagem.conteudo) ? null : triagem.texto,
    recebidoEm: triagem.recebidaEm ?? agora,
  });
  return responder(200, { ok: true, duplicado });
}
