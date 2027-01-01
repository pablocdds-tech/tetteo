import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextFetchEvent } from "next/dist/server/web/spec-extension/fetch-event";
import { NextRequest } from "next/server";

const AMBIENTE = {
  APP_URL: "https://app.example.com",
  APP_OPERACAO_URL: "https://pdv.example.com",
  APP_OPERACAO_ROTA: "/pdv",
  APP_LINKS_URL: "https://links.example.com",
  AUTH_SECRET: "segredo-ficticio-exclusivo-teste-proxy-2026",
  AUTH_TRUST_HOST: "true",
};
const anterior = { ...process.env };
const foto = "c".repeat(25);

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

describe("porta de entrada da página de links", () => {
  before(() => Object.assign(process.env, AMBIENTE));
  after(() => {
    for (const chave of Object.keys(AMBIENTE)) delete process.env[chave];
    Object.assign(process.env, anterior);
  });

  test("abre só a página do cliente, sem login e com proteções", async () => {
    for (const [caminho, interno] of [
      ["/?o=bio", "/bio"],
      ["/links", "/bio"],
      ["/privacidade", "/bio/privacidade"],
      ["/api/avaliacoes", "/bio/api/avaliacoes"],
      [`/foto/${foto}`, `/bio/foto/${foto}`],
      ["/reservas", "/bio/reservas"],
      ["/trabalhe", "/bio/trabalhe"],
      ["/api/tempos", "/bio/api/tempos"],
      [
        "/api/reservas/disponibilidade?data=2027-01-01",
        "/bio/api/reservas/disponibilidade",
      ],
    ]) {
      const r = await pedir("links.example.com", caminho);
      assert.equal(r.status, 200, caminho);
      assert.equal(
        new URL(r.headers.get("x-middleware-rewrite")!).pathname,
        interno,
      );
      assert.equal(r.headers.get("x-frame-options"), "DENY");
    }
    for (const caminho of [
      "/api/sugestoes",
      "/api/toques",
      "/api/reservas",
      "/api/reservas/consulta",
      "/api/reservas/cancelar",
      "/api/candidaturas",
    ]) {
      const envio = await pedir("links.example.com", caminho, "POST");
      assert.equal(
        new URL(envio.headers.get("x-middleware-rewrite")!).pathname,
        `/bio${caminho}`,
      );
      assert.equal((await pedir("links.example.com", caminho)).status, 404);
    }
  });
  test("nada do sistema existe nesse endereço", async () => {
    for (const caminho of [
      "/login",
      "/pdv",
      "/pagina-de-links",
      "/pagina-de-links/previa",
      "/api/auth/session",
      "/api/arquivos/x",
      "/api/pagina-de-links/curriculo/x",
      "/pagina-de-links/reservas",
      "/api/severina/tick",
      "/pedir",
      "/bio",
      "/foto/../login",
    ])
      assert.equal(
        (await pedir("links.example.com", caminho)).status,
        404,
        caminho,
      );
    assert.equal((await pedir("links.example.com", "/", "POST")).status, 404);
  });
  test("a página do cliente não abre pelos endereços do sistema", async () => {
    for (const host of ["app.example.com", "pdv.example.com"])
      for (const caminho of ["/bio", "/bio/api/sugestoes"])
        assert.equal((await pedir(host, caminho)).status, 404);
  });
  test("a tela da equipe continua atrás do login", async () => {
    const r = await pedir("app.example.com", "/pagina-de-links/previa");
    assert.equal(r.status, 307);
    assert.match(r.headers.get("location")!, /\/login/);
  });
  test("sem a variável, o endereço não abre nada", async () => {
    delete process.env.APP_LINKS_URL;
    try {
      for (const caminho of ["/", "/login"])
        assert.equal((await pedir("links.example.com", caminho)).status, 404);
    } finally {
      process.env.APP_LINKS_URL = AMBIENTE.APP_LINKS_URL;
    }
  });
  test("as exceções do login não furam o endereço", async () => {
    const { config } = await import("./proxy");
    for (const caminho of ["/login", "/api/auth/session", "/sobre"])
      assert.equal(
        unstable_doesMiddlewareMatch({
          config,
          nextConfig: {},
          url: `https://links.example.com${caminho}`,
          headers: { host: "links.example.com" },
        }),
        true,
        caminho,
      );
  });
  test("o endereço precisa começar com links. e ser só dele", async () => {
    const { configurarLinks } = await import("./lib/dominios-publicos");
    assert.throws(
      () => configurarLinks("https://bio.example.com", null),
      /comece com links/,
    );
    assert.throws(
      () =>
        configurarLinks(
          "https://links.example.com",
          null,
          "https://links.example.com",
        ),
      /domínio só dele/,
    );
    assert.equal(configurarLinks("", null), null);
  });
});
