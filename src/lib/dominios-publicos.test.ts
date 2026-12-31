import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  ambienteDaRequisicao,
  configurarCardapio,
  configurarDominios,
  destinoEntreAmbientes,
  destinoNoCardapio,
  ehCardapio,
  redirecionamentoAutenticacao,
  urlDaRequisicaoPublica,
} from "./dominios-publicos";

const config = configurarDominios(
  "https://app.example.com",
  "https://pdv.example.com",
  "/pdv",
)!;
const host = (valor: string, encaminhado?: string) =>
  new Headers({
    host: valor,
    ...(encaminhado ? { "x-forwarded-host": encaminhado } : {}),
  });

describe("domínios integrados", () => {
  test("link autenticado conserva a origem pública em instalação com domínio único", () => {
    assert.equal(
      urlDaRequisicaoPublica(
        "http://0.0.0.0:3087/checklists/acessar/execucao",
        host("localhost:3087"),
        null,
        "http://localhost:3087",
      )?.href,
      "http://localhost:3087/checklists/acessar/execucao",
    );
    assert.equal(
      urlDaRequisicaoPublica(
        "http://interno:3000/checklists/execucao",
        host("app.example.com"),
        null,
        "https://app.example.com",
      )?.origin,
      "https://app.example.com",
    );
  });
  test("domínio único recusa Host e encaminhamento adulterados", () => {
    for (const headers of [
      host("evil.example"),
      host("app.example.com", "evil.example"),
      host("app.example.com,evil.example"),
    ]) {
      assert.equal(
        urlDaRequisicaoPublica(
          "http://0.0.0.0:3000/checklists/execucao",
          headers,
          null,
          "https://app.example.com",
        ),
        null,
      );
    }
  });
  test("standalone reconstrói origem pública a partir do Host validado e conserva callback e query", () => {
    const interna =
      "https://0.0.0.0:3000/api/auth/callback/google?code=ficticio&state=estado%2Bteste";
    assert.equal(
      urlDaRequisicaoPublica(interna, host("pdv.example.com"), config)?.href,
      "https://pdv.example.com/api/auth/callback/google?code=ficticio&state=estado%2Bteste",
    );
    assert.equal(
      urlDaRequisicaoPublica(interna, host("app.example.com"), config)?.origin,
      config.principal,
    );
    assert.equal(
      urlDaRequisicaoPublica(interna, host("evil.example"), config),
      null,
    );
    assert.equal(
      urlDaRequisicaoPublica(
        interna,
        host("pdv.example.com", "evil.example"),
        config,
      ),
      null,
    );
    assert.equal(
      urlDaRequisicaoPublica(interna, host("localhost:3000"), null)?.href,
      interna,
    );
    assert.equal(
      urlDaRequisicaoPublica(
        "http://interno:3000//evil.example/pdv",
        host("pdv.example.com"),
        config,
      )?.host,
      "pdv.example.com",
    );
  });
  test("a instalação sem domínio operacional conserva as rotas e os hosts atuais", () => {
    assert.equal(configurarDominios("http://localhost:3000"), null);
    assert.equal(
      ambienteDaRequisicao(host("localhost:3000"), null),
      "principal",
    );
    assert.equal(
      destinoEntreAmbientes(null, "principal", "/pdv", "", "GET"),
      null,
    );
  });

  test("configuração exige duas origens distintas HTTPS e uma rota raiz", () => {
    for (const url of [
      "http://pdv.example.com",
      "https://u:p@pdv.example.com",
      "https://pdv.example.com/caminho",
      "https://pdv.example.com?x=1",
      "https://pdv.example.com#x",
      config.principal,
    ])
      assert.throws(() => configurarDominios(config.principal, url, "/pdv"));
    for (const rota of [
      undefined,
      "/",
      "//evil.example",
      "/pdv/novo",
      "/pdv?x=1",
    ])
      assert.throws(() =>
        configurarDominios(config.principal, config.operacional, rota),
      );
    assert.throws(() =>
      configurarDominios(undefined, config.operacional, "/pdv"),
    );
    assert.ok(
      configurarDominios(
        "http://localhost:3010",
        "http://pdv.localhost:3010",
        "/pdv",
      ),
    );
  });

  test("só hosts exatos, incluindo porta, são reconhecidos", () => {
    assert.equal(
      ambienteDaRequisicao(host("APP.EXAMPLE.COM", "app.example.com"), config),
      "principal",
    );
    assert.equal(
      ambienteDaRequisicao(host("pdv.example.com"), config),
      "operacional",
    );
    for (const valor of [
      "evil.example",
      "pdv.example.com.evil.example",
      "pdv.example.com:3000",
      "pdv.example.com,evil.example",
      "pdv.example.com.",
    ])
      assert.equal(ambienteDaRequisicao(host(valor), config), null);
    assert.equal(ambienteDaRequisicao(new Headers(), config), null);
    assert.equal(
      ambienteDaRequisicao(host("pdv.example.com", "evil.example"), config),
      null,
    );
    assert.equal(
      ambienteDaRequisicao(host("evil.example", "pdv.example.com"), config),
      null,
    );
  });

  test("endereços antigos e impressão abrem no novo ambiente com filtros intactos", () => {
    for (const caminho of ["/pdv", "/pdv/vendas", "/pdv/imprimir/venda"])
      for (const metodo of ["GET", "HEAD"])
        assert.deepEqual(
          destinoEntreAmbientes(
            config,
            "principal",
            caminho,
            "?visao=AGENDADOS",
            metodo,
          ),
          { url: `https://pdv.example.com${caminho}?visao=AGENDADOS` },
        );
    assert.equal(
      destinoEntreAmbientes(config, "principal", "/pdv-vizinho", "", "GET"),
      null,
    );
  });

  test("um atendimento antigo aberto nunca tem seu POST redirecionado entre origens", () => {
    assert.equal(
      destinoEntreAmbientes(
        config,
        "principal",
        "/pdv/novo-pedido",
        "",
        "POST",
      ),
      null,
    );
  });

  test("a raiz operacional leva diretamente à gestão e as rotas compartilhadas continuam disponíveis", () => {
    assert.deepEqual(
      destinoEntreAmbientes(config, "operacional", "/", "", "GET"),
      { url: "https://pdv.example.com/pdv" },
    );
    for (const caminho of [
      "/pdv",
      "/pdv/caixa",
      "/conta",
      "/login",
      "/api/crm/atendimento/clientes",
      "/api/arquivos/id",
    ])
      for (const metodo of ["GET", "POST"])
        assert.equal(
          destinoEntreAmbientes(config, "operacional", caminho, "", metodo),
          null,
        );
  });

  test("o atendimento dentro do PDV alcança conversas e nada da configuração", () => {
    const id = "3f0c2a4e-1b2c-4d5e-8f90-123456789abc";
    const ir = (caminho: string, metodo: string) =>
      destinoEntreAmbientes(config, "operacional", caminho, "", metodo);
    for (const caminho of [
      "/api/crm/virtual",
      `/api/crm/virtual/${id}`,
      `/api/crm/virtual/${id}/customer`,
      `/api/crm/virtual/${id}/messages`,
      "/api/crm/virtual/bind-customer",
      "/api/atendimento/media",
    ])
      for (const metodo of ["GET", "POST"])
        assert.equal(ir(caminho, metodo), null, `${metodo} ${caminho}`);
    // Ler a lista de números, sim; conectar, liberar ou pausar, não.
    assert.equal(ir("/api/crm/virtual/channels", "GET"), null);
    assert.deepEqual(ir("/api/crm/virtual/channels", "POST"), { status: 404 });
    for (const caminho of [
      "/api/crm/virtual/model",
      "/api/crm/virtual/knowledge",
      "/api/crm/virtual/settings",
      "/api/crm/virtual/policy",
      "/api/crm/virtual/history",
      "/api/crm/virtual-vizinho",
      `/api/crm/virtual/${id}/outra`,
      "/api/atendimento/webhook",
    ])
      assert.deepEqual(ir(caminho, "GET"), { status: 404 }, caminho);
  });

  test("administração volta ao Tetteo sem transportar escritas ou liberar APIs vizinhas", () => {
    assert.deepEqual(
      destinoEntreAmbientes(
        config,
        "operacional",
        "/cardapio/fichas",
        "?busca=pizza",
        "GET",
      ),
      { url: "https://app.example.com/cardapio/fichas?busca=pizza" },
    );
    assert.deepEqual(
      destinoEntreAmbientes(config, "operacional", "/estoque", "", "POST"),
      { status: 403 },
    );
    assert.deepEqual(
      destinoEntreAmbientes(config, "operacional", "/", "", "POST"),
      { status: 403 },
    );
    for (const caminho of [
      "/api/financeiro",
      "/api/crm/campaigns",
      "/api/crm-vizinho",
      "/api/arquivos-vizinho",
      "/api",
    ])
      assert.deepEqual(
        destinoEntreAmbientes(config, "operacional", caminho, "", "GET"),
        { status: 404 },
      );
  });

  test("retorno do login aceita apenas as origens configuradas e recusa redirecionamento aberto", () => {
    assert.equal(
      redirecionamentoAutenticacao(
        "/pdv?visao=AGENDADOS",
        config.operacional,
        config,
      ),
      "https://pdv.example.com/pdv?visao=AGENDADOS",
    );
    assert.equal(
      redirecionamentoAutenticacao(
        `${config.principal}/conta`,
        config.operacional,
        config,
      ),
      `${config.principal}/conta`,
    );
    for (const url of [
      "//evil.example/pdv",
      "https://pdv.example.com.evil.example",
      "javascript:alert(1)",
      "https://user@pdv.example.com/pdv",
      "https://pdv.example.com:444/pdv",
      "http://pdv.example.com",
    ])
      assert.equal(
        redirecionamentoAutenticacao(url, config.operacional, config),
        config.operacional,
      );
    assert.equal(
      redirecionamentoAutenticacao("/conta", "https://evil.example", config),
      `${config.principal}/conta`,
    );
    assert.equal(
      redirecionamentoAutenticacao(
        "https://evil.example",
        config.principal,
        null,
      ),
      config.principal,
    );
  });
});

describe("endereço público do cardápio", () => {
  const cardapio = configurarCardapio("https://cardapio.example.com", config)!;
  const codigo = "a".repeat(43);
  const ir = (caminho: string, metodo = "GET") =>
    destinoNoCardapio(caminho, metodo);
  test("sem endereço configurado, nada muda", () => {
    assert.equal(configurarCardapio(undefined, config), null);
    assert.equal(ehCardapio(host("cardapio.example.com"), null), false);
  });
  test("não pode repetir um endereço do sistema nem usar http público", () => {
    assert.throws(() => configurarCardapio("https://app.example.com", config));
    assert.throws(() => configurarCardapio("https://pdv.example.com", config));
    assert.throws(() =>
      configurarCardapio("http://cardapio.example.com", null),
    );
    assert.ok(configurarCardapio("http://cardapio.localhost:3000", null));
    assert.throws(
      () => configurarCardapio("https://menu.example.com", config),
      /cardapio\./,
    );
  });
  test("reconhece só o próprio host, sem encaminhamento adulterado", () => {
    assert.equal(ehCardapio(host("cardapio.example.com"), cardapio), true);
    assert.equal(
      ehCardapio(host("cardapio.example.com", "evil.example"), cardapio),
      false,
    );
    assert.equal(ehCardapio(host("app.example.com"), cardapio), false);
  });
  test("abre exatamente cardápio, acompanhamento, fotos e as duas APIs", () => {
    assert.deepEqual(ir("/"), { interno: "/pedir" });
    assert.deepEqual(ir(`/pedido/${codigo}`), {
      interno: `/pedir/pedido/${codigo}`,
    });
    assert.deepEqual(ir("/foto/cmabcdefghij0123456789abc"), {
      interno: "/pedir/foto/cmabcdefghij0123456789abc",
    });
    assert.deepEqual(ir("/api/pedido", "POST"), {
      interno: "/pedir/api/pedido",
    });
    assert.deepEqual(ir(`/api/pedido/${codigo}`), {
      interno: `/pedir/api/pedido/${codigo}`,
    });
    assert.deepEqual(ir("/_next/static/chunks/a.js"), { passar: true });
  });
  test("a aba do navegador mostra o símbolo da pizzaria, não o do sistema", () => {
    assert.deepEqual(ir("/favicon.ico"), { interno: "/pedir/icone" });
    assert.deepEqual(ir("/favicon.ico", "POST"), { status: 404 });
  });
  test("todo o resto não existe nesse endereço", () => {
    for (const [caminho, metodo] of [
      ["/login"],
      ["/pdv"],
      ["/pedir"],
      ["/pedir/api/pedido", "POST"],
      ["/api/auth/session"],
      ["/api/whatsapp/webhook", "POST"],
      ["/api/arquivos/abc"],
      ["/pedido/curto"],
      ["/foto/../../segredo"],
      ["/", "POST"],
      ["/api/pedido"],
      ["/_next/static/a.js", "POST"],
      [`/api/pedido/${codigo}`, "DELETE"],
    ])
      assert.deepEqual(ir(caminho, metodo), { status: 404 }, caminho);
  });
});
