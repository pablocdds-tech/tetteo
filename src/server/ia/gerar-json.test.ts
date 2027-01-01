import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import { gerarJson } from "./gerar-json";

const esquema = z.object({ resumo: z.string() }).strict();
const env = { GEMINI_API_KEYS: "chave-a,chave-b", GEMINI_MODELO: "modelo-x" };
const resposta = (texto: string, finishReason = "STOP") =>
  Response.json({
    candidates: [{ finishReason, content: { parts: [{ text: texto }] } }],
  });
const pedir = (f: (chave: string) => Response, e: typeof env | object = env) =>
  gerarJson(
    { instrucao: "i", dados: { n: 1 }, esquema },
    {
      env: e as Record<string, string>,
      fetch: (async (_u: unknown, init: RequestInit) =>
        f(
          (init.headers as Record<string, string>)["x-goog-api-key"],
        )) as typeof fetch,
    },
  );

describe("gerarJson", () => {
  it("devolve o que cabe no formato", async () => {
    assert.deepEqual(await pedir(() => resposta('{"resumo":"ok"}')), {
      resumo: "ok",
    });
  });
  it("troca de chave quando a primeira é recusada", async () => {
    const usadas: string[] = [];
    const r = await pedir((c) => {
      usadas.push(c);
      return c === "chave-a"
        ? new Response("", { status: 429 })
        : resposta('{"resumo":"ok"}');
    });
    assert.ok(r);
    assert.deepEqual(usadas, ["chave-a", "chave-b"]);
  });
  it("sem configuração, fora do formato ou cortada, devolve nulo", async () => {
    assert.equal(await pedir(() => assert.fail("não chama"), {}), null);
    assert.equal(await pedir(() => resposta('{"outra":1}')), null);
    assert.equal(await pedir(() => resposta("texto solto")), null);
    assert.equal(
      await pedir(() => resposta('{"resumo":"ok"}', "MAX_TOKENS")),
      null,
    );
    assert.equal(await pedir(() => new Response("", { status: 500 })), null);
  });
});
