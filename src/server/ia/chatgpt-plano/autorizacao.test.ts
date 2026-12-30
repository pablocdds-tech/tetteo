import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import {
  conferirRetorno,
  desafioPkce,
  enderecoDeAutorizacao,
  novaTentativa,
  novoHostId,
} from "./autorizacao";

const HOST = "urn:uuid:11111111-1111-4111-8111-111111111111";

describe("o identificador da máquina", () => {
  it("é um urn:uuid versão 4", () => {
    assert.match(
      novoHostId(),
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("a tentativa de login", () => {
  it("nasce com valores novos a cada vez e retorno em 127.0.0.1", () => {
    const a = novaTentativa(1455, null);
    const b = novaTentativa(1455, null);
    assert.notEqual(a.state, b.state);
    assert.notEqual(a.nonce, b.nonce);
    assert.notEqual(a.verificador, b.verificador);
    assert.equal(a.redirectUri, "http://127.0.0.1:1455/auth/callback");
    assert.equal(a.clientId, "dynamic_agent_client");
    assert.ok(a.verificador.length >= 43 && a.verificador.length <= 128);
  });

  it("no retorno de uma conta já registrada usa o client_id emitido", () => {
    assert.equal(novaTentativa(54321, "oaiapp_abc").clientId, "oaiapp_abc");
  });

  it("recusa porta fora da faixa", () => {
    assert.throws(() => novaTentativa(80, null), /porta/);
    assert.throws(() => novaTentativa(70000, null), /porta/);
  });
});

describe("o desafio PKCE", () => {
  it("é o SHA-256 do verificador em base64url sem preenchimento", () => {
    const esperado = createHash("sha256").update("abc").digest("base64url");
    assert.equal(desafioPkce("abc"), esperado);
    assert.ok(!desafioPkce("abc").includes("="));
  });
});

describe("o endereço de autorização", () => {
  it("no primeiro registro leva agent_name_hint e todos os campos", () => {
    const t = novaTentativa(1455, null);
    const url = new URL(enderecoDeAutorizacao(t, { hostId: HOST }));
    const p = url.searchParams;
    assert.equal(
      url.origin + url.pathname,
      "https://auth.openai.com/api/accounts/authorize",
    );
    assert.equal(p.get("response_type"), "code");
    assert.equal(p.get("client_id"), "dynamic_agent_client");
    assert.equal(p.get("agent_name_hint"), "Tetteo");
    assert.equal(p.get("ext_agent_host_id"), HOST);
    assert.equal(p.get("redirect_uri"), "http://127.0.0.1:1455/auth/callback");
    assert.equal(
      p.get("scope"),
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    );
    assert.equal(p.get("resource"), "https://api.openai.com/v1");
    assert.equal(p.get("state"), t.state);
    assert.equal(p.get("nonce"), t.nonce);
    assert.equal(p.get("code_challenge"), desafioPkce(t.verificador));
    assert.equal(p.get("code_challenge_method"), "S256");
    assert.equal(p.get("id_token_hint"), null);
  });

  it("na reautorização omite agent_name_hint e leva as dicas", () => {
    const t = novaTentativa(1455, "oaiapp_abc");
    const p = new URL(
      enderecoDeAutorizacao(t, {
        hostId: HOST,
        idTokenHint: "token.de.id",
        loginHint: "dono@exemplo.test",
      }),
    ).searchParams;
    assert.equal(p.get("client_id"), "oaiapp_abc");
    assert.equal(p.get("agent_name_hint"), null);
    assert.equal(p.get("id_token_hint"), "token.de.id");
    assert.equal(p.get("login_hint"), "dono@exemplo.test");
  });
});

describe("a conferência do retorno", () => {
  const novo = novaTentativa(1455, null);
  const volta = (campos: Record<string, string>) =>
    conferirRetorno(novo, new URLSearchParams(campos));

  it("aceita o registro novo e devolve o client_id emitido", () => {
    assert.deepEqual(
      volta({ state: novo.state, code: "c1", client_id: "oaiapp_novo" }),
      { tipo: "ok", code: "c1", clientId: "oaiapp_novo" },
    );
  });

  it("state diferente é erro, antes de olhar qualquer outra coisa", () => {
    assert.equal(volta({ state: "outro", code: "c1" }).tipo, "erro");
    assert.equal(
      volta({ state: "outro", error: "access_denied" }).tipo,
      "erro",
    );
  });

  it("access_denied é 'negado', sem código para trocar", () => {
    assert.deepEqual(volta({ state: novo.state, error: "access_denied" }), {
      tipo: "negado",
    });
  });

  it("registro novo sem client_id emitido é registro incompleto", () => {
    assert.equal(volta({ state: novo.state, code: "c1" }).tipo, "erro");
    assert.equal(
      volta({
        state: novo.state,
        code: "c1",
        client_id: "dynamic_agent_client",
      }).tipo,
      "erro",
    );
  });

  it("na reautorização o client_id pode faltar, mas não pode mudar", () => {
    const t = novaTentativa(1455, "oaiapp_abc");
    assert.deepEqual(
      conferirRetorno(t, new URLSearchParams({ state: t.state, code: "c2" })),
      { tipo: "ok", code: "c2", clientId: "oaiapp_abc" },
    );
    assert.equal(
      conferirRetorno(
        t,
        new URLSearchParams({
          state: t.state,
          code: "c2",
          client_id: "oaiapp_outro",
        }),
      ).tipo,
      "erro",
    );
  });

  it("retorno sem código é erro", () => {
    assert.equal(
      volta({ state: novo.state, client_id: "oaiapp_novo" }).tipo,
      "erro",
    );
  });
});
