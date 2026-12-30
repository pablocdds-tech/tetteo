import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ErroDeTokens,
  renovarTokens,
  revogarSessao,
  trocarCodigo,
} from "./tokens";

type Pedido = {
  url: string;
  metodo: string;
  tipo: string | null;
  corpo: URLSearchParams;
};

/** Um `fetch` de mentira que guarda o pedido e devolve o que mandarem. */
function buscarFalso(status: number, corpo: unknown) {
  const pedidos: Pedido[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    pedidos.push({
      url: String(url),
      metodo: init?.method ?? "GET",
      tipo: new Headers(init?.headers).get("content-type"),
      corpo: new URLSearchParams(String(init?.body ?? "")),
    });
    return new Response(corpo === null ? "" : JSON.stringify(corpo), {
      status,
    });
  }) as typeof fetch;
  return { buscar, pedidos };
}

const BOA = {
  access_token: "acesso-novo",
  refresh_token: "renovacao-nova",
  id_token: "id.token.novo",
  token_type: "Bearer",
  expires_in: 3600,
  scope:
    "chatgpt.tokens.use.direct email offline_access openid profile resource.invoke",
  earliest_refresh_at: "2026-12-30T12:50:00.000Z",
};

describe("a troca do código", () => {
  it("manda os campos certos, em formulário, sem client secret", async () => {
    const { buscar, pedidos } = buscarFalso(200, BOA);
    const r = await trocarCodigo(
      {
        clientId: "oaiapp_abc",
        code: "codigo",
        verificador: "verificador",
        redirectUri: "http://127.0.0.1:1455/auth/callback",
      },
      buscar,
    );
    const p = pedidos[0];
    assert.equal(p.url, "https://auth.openai.com/api/accounts/oauth/token");
    assert.equal(p.metodo, "POST");
    assert.equal(p.tipo, "application/x-www-form-urlencoded");
    assert.equal(p.corpo.get("grant_type"), "authorization_code");
    assert.equal(p.corpo.get("client_id"), "oaiapp_abc");
    assert.equal(p.corpo.get("code"), "codigo");
    assert.equal(p.corpo.get("code_verifier"), "verificador");
    assert.equal(
      p.corpo.get("redirect_uri"),
      "http://127.0.0.1:1455/auth/callback",
    );
    assert.equal(p.corpo.get("resource"), "https://api.openai.com/v1");
    assert.equal(p.corpo.get("client_secret"), null);

    assert.equal(r.accessToken, "acesso-novo");
    assert.equal(r.refreshToken, "renovacao-nova");
    assert.equal(r.idToken, "id.token.novo");
    assert.equal(r.expiraEmSegundos, 3600);
    assert.ok(r.escopos.includes("chatgpt.tokens.use.direct"));
    assert.equal(r.renovarAPartirDe?.toISOString(), "2026-12-30T12:50:00.000Z");
  });
});

describe("a renovação", () => {
  it("usa refresh_token, o client_id emitido e o recurso, sem scope", async () => {
    const { buscar, pedidos } = buscarFalso(200, {
      ...BOA,
      id_token: undefined,
    });
    const r = await renovarTokens(
      { clientId: "oaiapp_abc", refreshToken: "renovacao-velha" },
      buscar,
    );
    const corpo = pedidos[0].corpo;
    assert.equal(corpo.get("grant_type"), "refresh_token");
    assert.equal(corpo.get("client_id"), "oaiapp_abc");
    assert.equal(corpo.get("refresh_token"), "renovacao-velha");
    assert.equal(corpo.get("resource"), "https://api.openai.com/v1");
    assert.equal(corpo.get("scope"), null);
    assert.equal(r.idToken, null);
  });

  it("aceita earliest_refresh_at em segundos e ignora valor estranho", async () => {
    const emSegundos = await renovarTokens(
      { clientId: "c", refreshToken: "r" },
      buscarFalso(200, { ...BOA, earliest_refresh_at: 1798635000 }).buscar,
    );
    assert.equal(emSegundos.renovarAPartirDe?.getTime(), 1798635000 * 1000);
    const estranho = await renovarTokens(
      { clientId: "c", refreshToken: "r" },
      buscarFalso(200, { ...BOA, earliest_refresh_at: { x: 1 } }).buscar,
    );
    assert.equal(estranho.renovarAPartirDe, null);
  });

  for (const codigo of [
    "invalid_grant",
    "invalid_refresh_token",
    "token_expired",
    "refresh_token_expired",
    "refresh_token_invalidated",
    "refresh_token_reused",
    "invalid_client",
  ]) {
    it(`${codigo} é erro definitivo`, async () => {
      await assert.rejects(
        renovarTokens(
          { clientId: "c", refreshToken: "r" },
          buscarFalso(400, { error: codigo }).buscar,
        ),
        (e: unknown) =>
          e instanceof ErroDeTokens && e.definitivo && e.codigo === codigo,
      );
    });
  }

  it("5xx, rede caída e resposta sem campos NÃO são definitivos", async () => {
    await assert.rejects(
      renovarTokens(
        { clientId: "c", refreshToken: "r" },
        buscarFalso(503, null).buscar,
      ),
      (e: unknown) =>
        e instanceof ErroDeTokens && !e.definitivo && e.codigo === "http_503",
    );
    const semRede = (async () => {
      throw new Error("rede");
    }) as unknown as typeof fetch;
    await assert.rejects(
      renovarTokens({ clientId: "c", refreshToken: "r" }, semRede),
      (e: unknown) =>
        e instanceof ErroDeTokens &&
        !e.definitivo &&
        e.codigo === "indisponivel",
    );
    await assert.rejects(
      renovarTokens(
        { clientId: "c", refreshToken: "r" },
        buscarFalso(200, { access_token: "só isto" }).buscar,
      ),
      (e: unknown) =>
        e instanceof ErroDeTokens &&
        !e.definitivo &&
        e.codigo === "resposta_incompleta",
    );
  });

  it("a mensagem do erro nunca carrega token", async () => {
    try {
      await renovarTokens(
        { clientId: "c", refreshToken: "segredo-da-renovacao" },
        buscarFalso(400, { error: "invalid_grant" }).buscar,
      );
      assert.fail("deveria ter falhado");
    } catch (e) {
      assert.ok(!String((e as Error).message).includes("segredo-da-renovacao"));
    }
  });
});

describe("a revogação", () => {
  it("manda token, a dica do tipo e o client_id; 200 é sucesso", async () => {
    const { buscar, pedidos } = buscarFalso(200, null);
    const ok = await revogarSessao(
      {
        clientId: "oaiapp_abc",
        refreshToken: "renovacao",
        endereco: "https://auth.openai.com/oauth/revoke",
      },
      buscar,
    );
    assert.equal(ok, true);
    assert.equal(pedidos[0].url, "https://auth.openai.com/oauth/revoke");
    assert.equal(pedidos[0].corpo.get("token"), "renovacao");
    assert.equal(pedidos[0].corpo.get("token_type_hint"), "refresh_token");
    assert.equal(pedidos[0].corpo.get("client_id"), "oaiapp_abc");
  });

  it("qualquer outra coisa é 'não confirmada'", async () => {
    assert.equal(
      await revogarSessao(
        { clientId: "c", refreshToken: "r", endereco: "https://x.test/r" },
        buscarFalso(500, null).buscar,
      ),
      false,
    );
  });
});
