import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { midiaDoAmbiente } from "./provedor";

/**
 * O ÁUDIO DE UMA MENSAGEM, pela costura do Duke. O Evolution é de mentira:
 * nenhum teste fala com ele. Endereço, instância e chave são fictícios.
 */

const AMBIENTE = {
  EVOLUTION_URL: "https://evolution.invalid/",
  AV_EVOLUTION_API_KEY: "chave-de-teste",
};
const CANAL = { instancia: "sv-instancia-de-teste" };

/** Os primeiros bytes de uma nota de voz: Ogg com cabeçalho Opus. */
const NOTA_DE_VOZ = Buffer.concat([
  Buffer.from("OggS"),
  Buffer.alloc(24),
  Buffer.from("OpusHead"),
  Buffer.alloc(16),
]);

type Chamada = { url: string; chave: string | null; corpo: unknown };

function evolution(resposta: () => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  mock.method(globalThis, "fetch", async (url: unknown, init?: RequestInit) => {
    chamadas.push({
      url: String(url),
      chave: new Headers(init?.headers).get("apikey"),
      corpo: JSON.parse(String(init?.body)),
    });
    return resposta();
  });
  return chamadas;
}

const entrega = (bytes: Buffer, mimetype: string) => () =>
  Response.json({ base64: bytes.toString("base64"), mimetype });

afterEach(() => mock.restoreAll());

describe("o áudio de uma mensagem do Duke", () => {
  it("pede o arquivo pelo identificador da mensagem e devolve os bytes conferidos", async () => {
    const chamadas = evolution(entrega(NOTA_DE_VOZ, "audio/ogg; codecs=opus"));

    const audio = await midiaDoAmbiente(AMBIENTE)(CANAL, {
      idMensagem: "3EB0FICTICIO01",
    });

    assert.ok(audio.tipo === "ok");
    assert.equal(audio.arquivo, "audio/ogg");
    assert.deepEqual(Buffer.from(audio.bytes), NOTA_DE_VOZ);
    assert.deepEqual(chamadas, [
      {
        url: "https://evolution.invalid/chat/getBase64FromMediaMessage/sv-instancia-de-teste",
        chave: "chave-de-teste",
        // Só o identificador: nenhum endereço ou chave de mídia vindos de fora.
        corpo: {
          message: { key: { id: "3EB0FICTICIO01" } },
          convertToMp4: false,
        },
      },
    ]);
  });

  it("sem o Evolution configurado, nem tenta", async () => {
    const chamadas = evolution(entrega(NOTA_DE_VOZ, "audio/ogg"));
    for (const env of [
      {},
      { EVOLUTION_URL: "https://evolution.invalid" },
      { AV_EVOLUTION_API_KEY: "chave-de-teste" },
    ]) {
      assert.deepEqual(
        await midiaDoAmbiente(env)(CANAL, { idMensagem: "3EB0FICTICIO01" }),
        { tipo: "falha", motivo: "indisponivel" },
      );
    }
    assert.equal(chamadas.length, 0);
  });

  it("arquivo que não é o áudio que diz ser: formato", async () => {
    evolution(
      entrega(Buffer.from("isto não é um áudio de verdade"), "audio/ogg"),
    );
    assert.deepEqual(
      await midiaDoAmbiente(AMBIENTE)(CANAL, { idMensagem: "3EB0FICTICIO01" }),
      { tipo: "falha", motivo: "formato" },
    );
  });

  it("arquivo acima do limite: grande demais, sem ler o corpo", async () => {
    evolution(
      () =>
        new Response("{}", {
          headers: { "content-length": String(40 * 1024 * 1024) },
        }),
    );
    assert.deepEqual(
      await midiaDoAmbiente(AMBIENTE)(CANAL, { idMensagem: "3EB0FICTICIO01" }),
      { tipo: "falha", motivo: "grande-demais" },
    );
  });

  it("Evolution fora do ar ou identificador estranho: indisponível, sem o texto do erro", async () => {
    evolution(
      () => new Response("apikey chave-de-teste recusada", { status: 500 }),
    );
    const fora = await midiaDoAmbiente(AMBIENTE)(CANAL, {
      idMensagem: "3EB0FICTICIO01",
    });
    assert.deepEqual(fora, { tipo: "falha", motivo: "indisponivel" });
    assert.doesNotMatch(JSON.stringify(fora), /chave-de-teste/);

    const chamadas = evolution(entrega(NOTA_DE_VOZ, "audio/ogg"));
    assert.deepEqual(
      await midiaDoAmbiente(AMBIENTE)(CANAL, { idMensagem: "../outra/rota" }),
      { tipo: "falha", motivo: "indisponivel" },
    );
    assert.equal(chamadas.length, 0);
  });
});
