import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";

import { midiaDoAmbiente } from "./provedor";

/**
 * O ÁUDIO E A FOTO DE UMA MENSAGEM, pela costura do Duke. O Evolution é de mentira:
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

/** Os primeiros bytes de um JPG. Não é uma imagem de verdade. */
const FOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

const VOZ = { idMensagem: "3EB0FICTICIO01", tipo: "AUDIO" } as const;
const IMAGEM = { idMensagem: "3EB0FICTICIO02", tipo: "IMAGEM" } as const;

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
      tipo: "AUDIO",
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
      assert.deepEqual(await midiaDoAmbiente(env)(CANAL, VOZ), {
        tipo: "falha",
        motivo: "indisponivel",
      });
    }
    assert.equal(chamadas.length, 0);
  });

  it("arquivo que não é o áudio que diz ser: formato", async () => {
    evolution(
      entrega(Buffer.from("isto não é um áudio de verdade"), "audio/ogg"),
    );
    assert.deepEqual(await midiaDoAmbiente(AMBIENTE)(CANAL, VOZ), {
      tipo: "falha",
      motivo: "formato",
    });
  });

  it("arquivo acima do limite: grande demais, sem ler o corpo", async () => {
    evolution(
      () =>
        new Response("{}", {
          headers: { "content-length": String(40 * 1024 * 1024) },
        }),
    );
    assert.deepEqual(await midiaDoAmbiente(AMBIENTE)(CANAL, VOZ), {
      tipo: "falha",
      motivo: "grande-demais",
    });
  });

  it("Evolution fora do ar ou identificador estranho: indisponível, sem o texto do erro", async () => {
    evolution(
      () => new Response("apikey chave-de-teste recusada", { status: 500 }),
    );
    const fora = await midiaDoAmbiente(AMBIENTE)(CANAL, VOZ);
    assert.deepEqual(fora, { tipo: "falha", motivo: "indisponivel" });
    assert.doesNotMatch(JSON.stringify(fora), /chave-de-teste/);

    const chamadas = evolution(entrega(NOTA_DE_VOZ, "audio/ogg"));
    assert.deepEqual(
      await midiaDoAmbiente(AMBIENTE)(CANAL, {
        idMensagem: "../outra/rota",
        tipo: "AUDIO",
      }),
      { tipo: "falha", motivo: "indisponivel" },
    );
    assert.equal(chamadas.length, 0);
  });
});

describe("a foto de uma mensagem do Duke", () => {
  it("pede a imagem pelo identificador da mensagem e devolve os bytes conferidos", async () => {
    const chamadas = evolution(entrega(FOTO, "image/jpeg"));

    const foto = await midiaDoAmbiente(AMBIENTE)(CANAL, IMAGEM);

    assert.ok(foto.tipo === "ok");
    assert.equal(foto.arquivo, "image/jpeg");
    assert.deepEqual(Buffer.from(foto.bytes), FOTO);
    assert.deepEqual(chamadas, [
      {
        url: "https://evolution.invalid/chat/getBase64FromMediaMessage/sv-instancia-de-teste",
        chave: "chave-de-teste",
        corpo: {
          message: { key: { id: "3EB0FICTICIO02" } },
          convertToMp4: false,
        },
      },
    ]);
  });

  it("o que não é a imagem que diz ser, ou é outro tipo de arquivo: formato", async () => {
    for (const [bytes, declarado] of [
      [Buffer.from("isto não é uma imagem"), "image/jpeg"],
      [FOTO, "image/png"],
      [Buffer.from("%PDF-1.7 um documento"), "application/pdf"],
      // Um áudio de verdade pedido como imagem também não passa.
      [NOTA_DE_VOZ, "audio/ogg"],
    ] as const) {
      evolution(entrega(bytes, declarado));
      assert.deepEqual(await midiaDoAmbiente(AMBIENTE)(CANAL, IMAGEM), {
        tipo: "falha",
        motivo: "formato",
      });
      mock.restoreAll();
    }
  });

  it("imagem acima de 5 MB: grande demais", async () => {
    const grande = Buffer.concat([FOTO, Buffer.alloc(5 * 1024 * 1024)]);
    evolution(entrega(grande, "image/jpeg"));
    assert.deepEqual(await midiaDoAmbiente(AMBIENTE)(CANAL, IMAGEM), {
      tipo: "falha",
      motivo: "grande-demais",
    });
  });
});
