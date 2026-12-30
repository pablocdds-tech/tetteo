import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextFetchEvent } from "next/dist/server/web/spec-extension/fetch-event";
import { NextRequest } from "next/server";

const AMBIENTE = {
  APP_URL: "https://app.example.com",
  APP_OPERACAO_URL: "https://pdv.example.com",
  APP_OPERACAO_ROTA: "/pdv",
  APP_CARDAPIO_URL: "https://cardapio.example.com",
  AUTH_SECRET: "segredo-ficticio-exclusivo-teste-proxy-2026",
  AUTH_TRUST_HOST: "true",
};
const anterior = { ...process.env };
const codigo = "a".repeat(43);

async function pedir(host: string, caminho: string, method = "GET") {
  const { default: proxy } = await import("./proxy");
  const request = new NextRequest(`https://0.0.0.0:3000${caminho}`, {
    method,
    headers: { host, "x-forwarded-host": host, "x-forwarded-proto": "https" },
  });
  return (await proxy(
    request,
    new NextFetchEvent({ request, page: caminho, context: undefined }),
  ))!;
}

describe("porta de entrada do cardápio", () => {
  before(() => Object.assign(process.env, AMBIENTE));
  after(() => {
    for (const chave of Object.keys(AMBIENTE)) delete process.env[chave];
    Object.assign(process.env, anterior);
  });

  test("abre a página do cliente sem login, por dentro, com proteções", async () => {
    const r = await pedir("cardapio.example.com", "/?item=1");
    assert.equal(r.status, 200);
    const interno = new URL(r.headers.get("x-middleware-rewrite")!);
    assert.equal(interno.pathname, "/pedir");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("referrer-policy"), "same-origin");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(
      r.headers.get("content-security-policy")!,
      /frame-ancestors 'none'/,
    );
  });
  test("acompanhamento não fica em cache nem em buscador", async () => {
    const r = await pedir("cardapio.example.com", `/pedido/${codigo}`);
    assert.match(r.headers.get("cache-control")!, /no-store/);
    assert.match(r.headers.get("x-robots-tag")!, /noindex/);
  });
  test("nada do sistema existe nesse endereço", async () => {
    for (const caminho of [
      "/login",
      "/pdv",
      "/api/auth/session",
      "/api/severina/tick",
      "/fornecedor/cotacao",
      "/pedir",
    ])
      assert.equal(
        (await pedir("cardapio.example.com", caminho)).status,
        404,
        caminho,
      );
  });
  test("a página do cliente não abre pelos endereços do sistema", async () => {
    for (const host of ["app.example.com", "pdv.example.com"])
      for (const caminho of ["/pedir", "/pedir/api/pedido"])
        assert.equal((await pedir(host, caminho)).status, 404);
  });
  test("sem a variável, o endereço não abre nada", async () => {
    delete process.env.APP_CARDAPIO_URL;
    try {
      for (const caminho of ["/", "/login"])
        assert.equal(
          (await pedir("cardapio.example.com", caminho)).status,
          404,
        );
    } finally {
      process.env.APP_CARDAPIO_URL = AMBIENTE.APP_CARDAPIO_URL;
    }
  });
  test("as exceções do login não furam o endereço do cardápio", async () => {
    const { config } = await import("./proxy");
    const passa = (host: string, caminho: string) =>
      unstable_doesMiddlewareMatch({
        config,
        nextConfig: {},
        url: `https://${host}${caminho}`,
        headers: { host },
      });
    for (const caminho of [
      "/login",
      "/api/auth/session",
      "/api/severina/tick",
    ]) {
      assert.equal(passa("cardapio.example.com", caminho), true, caminho);
      assert.equal(passa("app.example.com", caminho), false, caminho);
    }
    assert.equal(passa("app.example.com", "/pedir"), true);
    assert.equal(passa("cardapio.example.com", "/_next/static/a.js"), false);
  });
});
