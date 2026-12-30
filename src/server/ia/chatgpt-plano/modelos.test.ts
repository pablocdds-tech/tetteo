import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor } from "../../agente/tipos";
import { listarModelos } from "./modelos";

describe("a lista de modelos da conta", () => {
  it("pede com o token e devolve só os de exibição, na ordem do servidor", async () => {
    let pedido: { url: string; autorizacao: string | null } | null = null;
    const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
      pedido = {
        url: String(url),
        autorizacao: new Headers(init?.headers).get("authorization"),
      };
      return new Response(
        JSON.stringify({
          models: [
            { slug: "modelo-b", display_name: "Modelo B", visibility: "list" },
            { slug: "oculto", display_name: "Oculto", visibility: "hide" },
            { slug: "modelo-a", display_name: "Modelo A", visibility: "list" },
            { slug: 7, display_name: "Quebrado", visibility: "list" },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    assert.deepEqual(await listarModelos("token-de-acesso", buscar), [
      { slug: "modelo-b", nome: "Modelo B" },
      { slug: "modelo-a", nome: "Modelo A" },
    ]);
    assert.deepEqual(pedido, {
      url: "https://api.openai.com/v1/models",
      autorizacao: "Bearer token-de-acesso",
    });
  });

  it("recusa do servidor vira falha do motor, sem o token na mensagem", async () => {
    const buscar = (async () =>
      new Response(JSON.stringify({ detail: "não" }), {
        status: 401,
      })) as unknown as typeof fetch;
    await assert.rejects(
      listarModelos("token-secreto-xyz", buscar),
      (e: unknown) =>
        e instanceof FalhaDoMotor &&
        e.tipo === "acesso-recusado" &&
        !e.message.includes("token-secreto-xyz"),
    );
  });

  it("resposta sem a lista é defeito", async () => {
    const buscar = (async () =>
      new Response(JSON.stringify({ data: [] }), {
        status: 200,
      })) as unknown as typeof fetch;
    await assert.rejects(
      listarModelos("t", buscar),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "defeito",
    );
  });
});
