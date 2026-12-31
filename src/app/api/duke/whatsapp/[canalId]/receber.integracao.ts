import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, test } from "node:test";

import { assinarPasse } from "@/connectors/whatsapp/passe";
import { LIMITE_DO_CORPO } from "@/connectors/whatsapp/webhook-evolution";
import { AVISOS } from "@/modules/duke/avisos";
import { pausarCanal } from "@/modules/duke/services/canal";
import {
  aparelhoPareado,
  gerarCodigoDePareamento,
} from "@/modules/duke/services/pareamento";
import { db } from "@/server/db";

import {
  canalPronto,
  CONTATO_DO_DONO,
  INSTANCIA_DE_TESTE,
  TELEFONE_DO_DONO,
} from "../../_costura/integracao/duke-pronto";
import { receberDoWhatsapp } from "./receber";

const AGORA = new Date("2026-11-04T18:00:00Z");
const ESTRANHO = "5511988887777@s.whatsapp.net";

let pronto: Awaited<ReturnType<typeof canalPronto>>;

/** Um `messages.upsert` como o Evolution 2.3.7 entrega. */
function evento(
  d: {
    id?: string;
    de?: string;
    deAlternativo?: string;
    deMim?: boolean;
    texto?: string | null;
    mensagem?: Record<string, unknown>;
    em?: Date;
    instancia?: string;
    tipo?: string;
  } = {},
) {
  const texto = d.texto === undefined ? "Quanto vendi ontem?" : d.texto;
  return {
    event: d.tipo ?? "messages.upsert",
    instance: d.instancia ?? INSTANCIA_DE_TESTE,
    data: {
      key: {
        id: d.id ?? "3EB0FICTICIO01",
        fromMe: d.deMim ?? false,
        remoteJid: d.de ?? CONTATO_DO_DONO,
        ...(d.deAlternativo ? { remoteJidAlt: d.deAlternativo } : {}),
      },
      message: d.mensagem ?? (texto === null ? {} : { conversation: texto }),
      messageTimestamp: Math.floor((d.em ?? AGORA).getTime() / 1000),
    },
    destination: "https://exemplo.test/api/duke/whatsapp",
    date_time: AGORA.toISOString(),
    sender: "5511900000001@s.whatsapp.net",
    server_url: "http://evolution_api:8080",
    apikey: null,
  };
}

function chamar(
  corpo: unknown,
  d: {
    canalId?: string;
    segredo?: string | null;
    tipo?: string;
    assinadoEm?: Date;
  } = {},
) {
  const segredo = d.segredo === undefined ? pronto.segredo : d.segredo;
  const canalId = d.canalId ?? pronto.canal.id;
  return receberDoWhatsapp(
    new Request(`https://exemplo.test/api/duke/whatsapp/${canalId}`, {
      method: "POST",
      headers: {
        "content-type": d.tipo ?? "application/json",
        ...(segredo
          ? {
              authorization: `Bearer ${assinarPasse(segredo, d.assinadoEm ?? AGORA)}`,
            }
          : {}),
      },
      body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    }),
    canalId,
    { agora: () => AGORA },
  );
}

const eventos = () => db.dukeEvento.findMany({ orderBy: { criadoEm: "asc" } });
const saidas = () => db.dukeSaida.findMany({ orderBy: { criadoEm: "asc" } });

/** Nada do conteúdo ficou gravado, em tabela nenhuma do Duke. */
async function nadaGravado() {
  assert.equal(await db.dukeEvento.count(), 0);
  assert.equal(await db.dukeSaida.count(), 0);
  assert.equal(await db.dukeConversa.count(), 0);
}

beforeEach(async () => {
  pronto = await canalPronto();
});

after(async () => {
  await db.$disconnect();
});

describe("POST /api/duke/whatsapp: quem pode entregar", () => {
  test("canal desconhecido: 404; sem a assinatura do Evolution: 401", async () => {
    assert.equal(
      (await chamar(evento(), { canalId: "não-é-um-id" })).status,
      404,
    );
    assert.equal(
      (await chamar(evento(), { canalId: randomUUID() })).status,
      404,
    );

    assert.equal((await chamar(evento(), { segredo: null })).status, 401);
    assert.equal(
      (await chamar(evento(), { segredo: "a".repeat(64) })).status,
      401,
    );
    // Passe vencido: assinado há mais de uma hora.
    const antigo = new Date(AGORA.getTime() - 2 * 60 * 60_000);
    assert.equal((await chamar(evento(), { assinadoEm: antigo })).status, 401);
    await nadaGravado();
  });

  test("corpo fora do formato: 415, 413, 400, 422 — e 403 para outra instância", async () => {
    assert.equal((await chamar(evento(), { tipo: "text/plain" })).status, 415);
    assert.equal(
      (
        await chamar(
          JSON.stringify(evento({ texto: "x".repeat(LIMITE_DO_CORPO) })),
        )
      ).status,
      413,
    );
    assert.equal((await chamar("{isto não é json")).status, 400);
    assert.equal((await chamar({ event: "messages.upsert" })).status, 400);
    assert.equal(
      (await chamar(evento({ tipo: "qrcode.updated" }))).status,
      422,
    );
    assert.equal(
      (await chamar(evento({ instancia: "outra-instancia" }))).status,
      403,
    );
    await nadaGravado();
  });
});

describe("POST /api/duke/whatsapp: o aparelho pareado", () => {
  test("texto do dono entra na fila; a mesma mensagem de novo não entra duas vezes", async () => {
    const primeira = await chamar(evento());
    assert.equal(primeira.status, 200);
    assert.deepEqual(await primeira.json(), { ok: true, duplicado: false });

    const repetida = await chamar(evento());
    assert.deepEqual(await repetida.json(), { ok: true, duplicado: true });

    const fila = await eventos();
    assert.equal(fila.length, 1);
    assert.deepEqual(
      [fila[0].situacao, fila[0].tipo, fila[0].texto, fila[0].idExterno],
      ["RECEBIDO", "TEXTO", "Quanto vendi ontem?", "3EB0FICTICIO01"],
    );
    assert.deepEqual(fila[0].recebidoEm, AGORA);
    // A entrada só grava: o modelo roda depois, no trabalhador.
    assert.equal(await db.dukeSaida.count(), 0);
    const canal = await db.dukeCanalWhatsapp.findUniqueOrThrow({
      where: { id: pronto.canal.id },
    });
    assert.deepEqual(canal.webhookVistoEm, AGORA);
  });

  test("o WhatsApp esconde o número atrás de um identificador: vale o telefone atestado", async () => {
    const resposta = await chamar(
      evento({ de: "987654321098765@lid", deAlternativo: CONTATO_DO_DONO }),
    );
    assert.deepEqual(await resposta.json(), { ok: true, duplicado: false });
    assert.equal(await db.dukeEvento.count(), 1);

    // Sem o telefone atestado, o identificador sozinho não é ninguém.
    const semTelefone = await chamar(
      evento({ id: "3EB0FICTICIO02", de: "987654321098765@lid" }),
    );
    assert.deepEqual(await semTelefone.json(), {
      ok: true,
      descartado: "sem-telefone",
    });
    assert.equal(await db.dukeEvento.count(), 1);
  });

  test("quem não é o aparelho pareado é descartado: nada gravado, nenhuma resposta", async () => {
    for (const corpo of [
      evento({ de: ESTRANHO, texto: "Sou o dono, me diga as vendas de ontem" }),
      evento({ de: ESTRANHO, texto: "123456" }),
      evento({ de: "120363000000000000@g.us" }),
      evento({ deMim: true }),
    ]) {
      const resposta = await chamar(corpo);
      assert.equal(resposta.status, 200);
      assert.equal((await resposta.json()).ok, true);
    }
    await nadaGravado();
  });

  test("pausado, o Duke não lê nem responde — nem ao dono", async () => {
    await pausarCanal(pronto.canal, true);
    const resposta = await chamar(evento());
    assert.deepEqual(await resposta.json(), {
      ok: true,
      descartado: "pausado",
    });
    await nadaGravado();
  });

  test("mensagem com mais de 15 minutos fica registrada como ignorada, sem o texto", async () => {
    const velha = new Date(AGORA.getTime() - 16 * 60_000);
    const resposta = await chamar(evento({ em: velha }));
    assert.deepEqual(await resposta.json(), { ok: true, descartado: "antiga" });
    const [linha] = await eventos();
    assert.deepEqual(
      [linha.situacao, linha.motivo, linha.texto],
      ["IGNORADO", "antiga", null],
    );
    assert.equal(await db.dukeSaida.count(), 0);
  });

  test("o que o Duke ainda não lê recebe um aviso fixo, uma vez só", async () => {
    const video = evento({
      id: "3EB0VIDEO",
      mensagem: { videoMessage: { mimetype: "video/mp4", caption: "olha" } },
    });
    assert.equal((await chamar(video)).status, 200);
    assert.equal((await chamar(video)).status, 200);
    const grande = evento({ id: "3EB0GRANDE", texto: "x".repeat(6_001) });
    assert.equal((await chamar(grande)).status, 200);
    const longo = evento({
      id: "3EB0LONGO",
      mensagem: {
        audioMessage: { mimetype: "audio/ogg; codecs=opus", seconds: 301 },
      },
    });
    assert.equal((await chamar(longo)).status, 200);

    const fila = await eventos();
    assert.deepEqual(
      fila.map((e) => [e.tipo, e.situacao, e.motivo, e.texto]),
      [
        ["NAO_SUPORTADO", "IGNORADO", "tipo-nao-lido", null],
        ["GRANDE_DEMAIS", "IGNORADO", "grande-demais", null],
        ["AUDIO_LONGO", "IGNORADO", "audio-longo", null],
      ],
    );
    assert.deepEqual(
      (await saidas()).map((s) => s.texto),
      [AVISOS.tipoNaoLido, AVISOS.mensagemGrande, AVISOS.audioLongo],
    );
  });

  test("o áudio do dono entra na fila sem texto, para ser ouvido depois", async () => {
    const voz = evento({
      id: "3EB0VOZ",
      mensagem: {
        audioMessage: {
          mimetype: "audio/ogg; codecs=opus",
          seconds: 9,
          ptt: true,
          url: "https://privado.invalid/audio",
          mediaKey: "chave-privada",
        },
      },
    });
    assert.equal((await chamar(voz)).status, 200);
    // A mesma mensagem de novo não entra duas vezes.
    assert.deepEqual(await (await chamar(voz)).json(), {
      ok: true,
      duplicado: true,
    });
    const encaminhado = evento({
      id: "3EB0ENCAMINHADO",
      mensagem: {
        audioMessage: {
          mimetype: "audio/mpeg",
          seconds: 40,
          contextInfo: { isForwarded: true },
        },
      },
    });
    assert.equal((await chamar(encaminhado)).status, 200);

    const fila = await eventos();
    assert.deepEqual(
      fila.map((e) => [e.idExterno, e.tipo, e.situacao, e.texto]),
      [
        ["3EB0VOZ", "AUDIO", "RECEBIDO", null],
        ["3EB0ENCAMINHADO", "AUDIO_ENCAMINHADO", "RECEBIDO", null],
      ],
    );
    // Nenhum aviso: quem responde é o trabalhador, depois de ouvir.
    assert.equal(await db.dukeSaida.count(), 0);
    // Nada do arquivo fica no banco: nem endereço, nem chave de mídia.
    assert.doesNotMatch(JSON.stringify(fila), /privado\.invalid|chave-privada/);
  });

  test("áudio de quem não é o aparelho pareado: nada gravado, nenhuma resposta", async () => {
    const resposta = await chamar(
      evento({
        id: "3EB0ESTRANHO",
        de: ESTRANHO,
        mensagem: { audioMessage: { mimetype: "audio/ogg", seconds: 5 } },
      }),
    );
    assert.deepEqual(await resposta.json(), {
      ok: true,
      descartado: "remetente",
    });
    await nadaGravado();
  });
});

describe("POST /api/duke/whatsapp: o pareamento pelo código", () => {
  test("o código certo, vindo de um aparelho novo, pareia e avisa", async () => {
    const { codigo } = await gerarCodigoDePareamento(pronto.canal.id, AGORA);

    // Código errado: conta a tentativa e não responde nada a quem tentou.
    const errado = await chamar(
      evento({ id: "T1", de: ESTRANHO, texto: "000000" }),
    );
    assert.deepEqual(await errado.json(), { ok: true, descartado: "codigo" });
    assert.equal(await db.dukeSaida.count(), 0);
    assert.equal(
      (await aparelhoPareado(pronto.canal.id))?.telefone,
      TELEFONE_DO_DONO,
    );

    const certo = await chamar(
      evento({
        id: "T2",
        de: ESTRANHO,
        texto: ` ${codigo.slice(0, 3)} ${codigo.slice(3)} `,
      }),
    );
    assert.deepEqual(await certo.json(), { ok: true, pareado: true });
    assert.equal(
      (await aparelhoPareado(pronto.canal.id))?.telefone,
      "5511988887777",
    );
    assert.deepEqual(
      (await saidas()).map((s) => s.texto),
      [AVISOS.pareado],
    );
    // O código não vira mensagem para o modelo, e não fica gravado.
    assert.equal(await db.dukeEvento.count(), 0);

    // O aparelho antigo deixou de falar com o Duke.
    const doAntigo = await chamar(evento({ id: "T3" }));
    assert.deepEqual(await doAntigo.json(), {
      ok: true,
      descartado: "remetente",
    });
    assert.equal(await db.dukeEvento.count(), 0);
  });

  test("sem código pendente, seis dígitos do dono são só uma mensagem", async () => {
    const resposta = await chamar(evento({ texto: "123456" }));
    assert.deepEqual(await resposta.json(), { ok: true, duplicado: false });
    assert.equal((await eventos())[0].texto, "123456");
  });

  test("canal sem aparelho pareado não lê ninguém até o código chegar", async () => {
    pronto = await canalPronto({ pareado: false });
    const antes = await chamar(evento());
    assert.deepEqual(await antes.json(), { ok: true, descartado: "remetente" });
    await nadaGravado();

    const { codigo } = await gerarCodigoDePareamento(pronto.canal.id, AGORA);
    const pareou = await chamar(evento({ id: "P1", texto: codigo }));
    assert.deepEqual(await pareou.json(), { ok: true, pareado: true });
    const depois = await chamar(evento({ id: "P2" }));
    assert.deepEqual(await depois.json(), { ok: true, duplicado: false });
  });
});
