import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  criarOuvidoGemini,
  LIMITE_DO_OUVIDO_BYTES,
  MODELO_PADRAO_DO_OUVIDO,
  ouvidoDoAmbiente,
} from "./gemini";

const NOTA_DE_VOZ = {
  bytes: new Uint8Array([79, 103, 103, 83, 1, 2, 3]),
  tipo: "audio/ogg",
};

type Chamada = { url: string; chave: string | null; corpo: unknown };

/** Um Google de mentira: guarda o que recebeu e responde pelo roteiro. */
function google(roteiro: (Response | Error)[]) {
  const chamadas: Chamada[] = [];
  const buscar = (async (url: RequestInfo | URL, init?: RequestInit) => {
    chamadas.push({
      url: String(url),
      chave: new Headers(init?.headers).get("x-goog-api-key"),
      corpo: JSON.parse(String(init?.body)),
    });
    const proxima = roteiro.shift();
    if (!proxima) throw new Error("o roteiro acabou");
    if (proxima instanceof Error) throw proxima;
    return proxima;
  }) as typeof fetch;
  return { buscar, chamadas };
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });

const transcrito = (texto: string) =>
  json({
    status: "completed",
    steps: [{ type: "model_output", content: [{ type: "text", text: texto }] }],
    model: "modelo-de-teste",
  });

const ouvido = (
  roteiro: (Response | Error)[],
  chaves = ["chave-um"],
  modelo = "modelo-de-teste",
) => {
  const g = google(roteiro);
  return {
    ...g,
    // Relógio parado: a duração não depende da máquina que roda o teste.
    ouvido: criarOuvidoGemini({
      chaves,
      modelo,
      buscar: g.buscar,
      agora: () => 1_000,
    }),
  };
};

describe("o ouvido pelo Gemini: o pedido", () => {
  it("manda o áudio dentro do pedido, em português, sem guardar nada no Google", async () => {
    const { ouvido: o, chamadas } = ouvido([transcrito("Quanto vendi ontem?")]);

    assert.deepEqual(await o.transcrever(NOTA_DE_VOZ), {
      tipo: "ok",
      texto: "Quanto vendi ontem?",
      modelo: "modelo-de-teste",
      duracaoMs: 0,
    });
    assert.equal(chamadas.length, 1);
    // A chave vai no cabeçalho, nunca no endereço.
    assert.equal(
      chamadas[0].url,
      "https://generativelanguage.googleapis.com/v1beta/interactions",
    );
    assert.equal(chamadas[0].chave, "chave-um");
    assert.deepEqual(chamadas[0].corpo, {
      model: "modelo-de-teste",
      store: false,
      input: [
        {
          type: "audio",
          data: Buffer.from(NOTA_DE_VOZ.bytes).toString("base64"),
          mime_type: "audio/ogg",
        },
      ],
      generation_config: {
        transcription_config: { language_codes: ["pt-BR"] },
      },
    });
  });

  it("o m4a que os bytes atestam vai com o nome que o Google usa", async () => {
    const { ouvido: o, chamadas } = ouvido([transcrito("oi")]);
    await o.transcrever({ bytes: new Uint8Array([1]), tipo: "audio/mp4" });
    const corpo = chamadas[0].corpo as { input: { mime_type: string }[] };
    assert.equal(corpo.input[0].mime_type, "audio/m4a");
  });

  it("junta os pedaços do texto e ignora o que não é saída do modelo", async () => {
    const { ouvido: o } = ouvido([
      json({
        status: "completed",
        steps: [
          { type: "outra-coisa", content: [{ type: "text", text: "fora" }] },
          {
            type: "model_output",
            content: [
              { type: "text", text: "Como está o caixa" },
              { type: "anotacao", text: "fora" },
              { type: "text", text: " de hoje?\n" },
            ],
          },
        ],
      }),
    ]);
    const r = await o.transcrever(NOTA_DE_VOZ);
    assert.ok(r.tipo === "ok");
    assert.equal(r.texto, "Como está o caixa de hoje?");
  });
});

describe("o ouvido pelo Gemini: quando não dá para ouvir", () => {
  it("sem chave ou com nome de modelo estranho, nem tenta", async () => {
    for (const [chaves, modelo] of [
      [[], "modelo-de-teste"],
      [[" "], "modelo-de-teste"],
      [["chave"], ""],
      [["chave"], "modelo/../outro"],
    ] as [string[], string][]) {
      const { ouvido: o, chamadas } = ouvido([], chaves, modelo);
      assert.deepEqual(await o.transcrever(NOTA_DE_VOZ), {
        tipo: "falha",
        motivo: "nao-configurado",
      });
      assert.equal(chamadas.length, 0);
    }
  });

  it("tipo que não é áudio aceito, arquivo vazio ou grande demais: nem tenta", async () => {
    const { ouvido: o, chamadas } = ouvido([]);
    assert.deepEqual(
      await o.transcrever({ bytes: new Uint8Array([1]), tipo: "video/mp4" }),
      { tipo: "falha", motivo: "audio-invalido" },
    );
    assert.deepEqual(
      await o.transcrever({ bytes: new Uint8Array(), tipo: "audio/ogg" }),
      { tipo: "falha", motivo: "audio-invalido" },
    );
    assert.deepEqual(
      await o.transcrever({
        bytes: new Uint8Array(LIMITE_DO_OUVIDO_BYTES + 1),
        tipo: "audio/ogg",
      }),
      { tipo: "falha", motivo: "grande-demais" },
    );
    assert.equal(chamadas.length, 0);
  });

  it("áudio sem fala volta como vazio", async () => {
    const { ouvido: o } = ouvido([
      json({ status: "completed", model: "modelo-de-teste" }),
      transcrito("   "),
    ]);
    assert.equal((await o.transcrever(NOTA_DE_VOZ)).tipo, "vazio");
    assert.equal((await o.transcrever(NOTA_DE_VOZ)).tipo, "vazio");
  });

  it("limite ou chave recusada: passa para a próxima chave", async () => {
    const { ouvido: o, chamadas } = ouvido(
      [
        json({ error: { status: "RESOURCE_EXHAUSTED" } }, 429),
        json([{ error: { details: [{ reason: "API_KEY_INVALID" }] } }], 400),
        transcrito("deu certo"),
      ],
      ["chave-um", "chave-dois", "chave-tres"],
    );
    const r = await o.transcrever(NOTA_DE_VOZ);
    assert.ok(r.tipo === "ok");
    assert.deepEqual(
      chamadas.map((c) => c.chave),
      ["chave-um", "chave-dois", "chave-tres"],
    );
  });

  it("depois de um acerto, a próxima chamada começa pela chave seguinte", async () => {
    const { ouvido: o, chamadas } = ouvido(
      [transcrito("um"), transcrito("dois"), transcrito("tres")],
      ["chave-um", "chave-dois"],
    );
    await o.transcrever(NOTA_DE_VOZ);
    await o.transcrever(NOTA_DE_VOZ);
    await o.transcrever(NOTA_DE_VOZ);
    assert.deepEqual(
      chamadas.map((c) => c.chave),
      ["chave-um", "chave-dois", "chave-um"],
    );
  });

  it("todas as chaves no limite ou recusadas: diz qual foi o problema", async () => {
    const limite = ouvido(
      [json({}, 429), json({}, 429)],
      ["chave-um", "chave-dois"],
    );
    assert.deepEqual(await limite.ouvido.transcrever(NOTA_DE_VOZ), {
      tipo: "falha",
      motivo: "limite",
    });
    const recusada = ouvido([json({}, 403)]);
    assert.deepEqual(await recusada.ouvido.transcrever(NOTA_DE_VOZ), {
      tipo: "falha",
      motivo: "credencial",
    });
  });

  it("arquivo que o Google não abre: não insiste em outra chave", async () => {
    const { ouvido: o, chamadas } = ouvido(
      [json({ error: { code: "invalid_request" } }, 400)],
      ["chave-um", "chave-dois"],
    );
    assert.deepEqual(await o.transcrever(NOTA_DE_VOZ), {
      tipo: "falha",
      motivo: "audio-invalido",
    });
    assert.equal(chamadas.length, 1);
  });

  it("fora do ar, sem resposta ou resposta fora do formato: indisponível, sem o texto do erro", async () => {
    const casos: (Response | Error)[] = [
      json({ error: "interno" }, 503),
      new Error("a chave chave-um vazou aqui"),
      new Response("<html>", { status: 200 }),
      json({ status: "failed" }),
      json({ status: "completed", steps: "texto" }),
    ];
    for (const caso of casos) {
      const { ouvido: o, chamadas } = ouvido(
        [caso],
        ["chave-um", "chave-dois"],
      );
      const r = await o.transcrever(NOTA_DE_VOZ);
      assert.deepEqual(r, { tipo: "falha", motivo: "indisponivel" });
      assert.equal(chamadas.length, 1);
      assert.doesNotMatch(JSON.stringify(r), /chave-um/);
    }
  });
});

describe("o ouvido do ambiente", () => {
  it("usa as chaves que o servidor já tem e o modelo do desenho, trocável pelo ambiente", async () => {
    assert.deepEqual(await ouvidoDoAmbiente({}).transcrever(NOTA_DE_VOZ), {
      tipo: "falha",
      motivo: "nao-configurado",
    });
    assert.equal(MODELO_PADRAO_DO_OUVIDO, "gemini-transcribe-1");
  });
});
