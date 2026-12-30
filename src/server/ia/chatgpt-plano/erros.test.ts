import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor, type TipoDeFalha } from "../../agente/tipos";
import { falhaDe, falhaPor } from "./erros";

describe("o mapa de erros da rota do plano", () => {
  const casos: [number | null, string | null, TipoDeFalha][] = [
    [429, "subscription_sharing_usage_limit_exceeded", "limite-do-plano"],
    [503, "subscription_sharing_usage_unavailable", "indisponivel"],
    [503, "subscription_sharing_user_unavailable", "indisponivel"],
    [403, "subscription_sharing_user_not_eligible", "nao-elegivel"],
    [
      400,
      "subscription_sharing_unsupported_capability",
      "capacidade-nao-suportada",
    ],
    [403, "subscription_sharing_route_not_supported", "defeito"],
    [401, "subscription_sharing_invalid_user", "acesso-recusado"],
    [403, "chatpass_v2_scope_not_authorized", "acesso-recusado"],
    [403, "chatpass_v2_invalid_authorization_context", "acesso-recusado"],
    [401, null, "acesso-recusado"],
    [403, null, "nao-elegivel"],
    [429, null, "indisponivel"],
    [503, null, "indisponivel"],
    [500, null, "indisponivel"],
    [400, null, "defeito"],
    [null, "server_error", "indisponivel"],
    [null, null, "defeito"],
  ];
  for (const [status, codigo, tipo] of casos) {
    it(`${status ?? "sem status"} / ${codigo ?? "sem código"} → ${tipo}`, () => {
      assert.equal(falhaPor(status, codigo).tipo, tipo);
    });
  }

  it("o detalhe é o código, ou o status quando não há código", () => {
    assert.equal(falhaPor(429, "abc").detalhe, "abc");
    assert.equal(falhaPor(503, null).detalhe, "http_503");
    assert.equal(falhaPor(null, null).detalhe, "sem_codigo");
  });
});

describe("a tradução de um erro qualquer", () => {
  it("falha do motor passa direto", () => {
    const falha = new FalhaDoMotor("limite-do-plano", "x");
    assert.equal(falhaDe(falha), falha);
  });

  it("erro do SDK é lido por status e código", () => {
    assert.equal(
      falhaDe({
        status: 429,
        code: "subscription_sharing_usage_limit_exceeded",
      }).tipo,
      "limite-do-plano",
    );
    assert.equal(falhaDe({ status: 401 }).tipo, "acesso-recusado");
  });

  it("rede caída é 'indisponível'; pedido interrompido é 'incompleta'", () => {
    assert.equal(falhaDe(new TypeError("fetch failed")).tipo, "indisponivel");
    assert.equal(
      falhaDe(Object.assign(new Error("x"), { name: "APIConnectionError" }))
        .tipo,
      "indisponivel",
    );
    assert.equal(
      falhaDe(Object.assign(new Error("x"), { name: "AbortError" })).tipo,
      "resposta-incompleta",
    );
  });

  it("o que não se reconhece é defeito", () => {
    assert.equal(falhaDe(new Error("qualquer")).tipo, "defeito");
    assert.equal(falhaDe("texto").tipo, "defeito");
  });
});
