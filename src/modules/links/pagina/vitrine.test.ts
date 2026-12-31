import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aplicarSecao } from "./conteudo";
import { conteudoInicial } from "./inicial";
import type { ConfiguracaoDoSite } from "./types";
import { destaquesDeHoje, escreverPreco, lerOpcoes, lerPreco } from "./vitrine";

const base = (): ConfiguracaoDoSite => {
  const cfg = conteudoInicial("Casa Fictícia", "Matriz");
  cfg.lojas[0].canais.pedido = { tipo: "outro", url: "https://example.com/" };
  return cfg;
};
const aplicar = (secao: string, campos: Record<string, string>) => {
  const r = aplicarSecao(base(), secao, campos);
  assert.ok(r.ok, r.ok ? "" : r.erros.join(" "));
  return r.cfg;
};
const errosDe = (secao: string, campos: Record<string, string>) => {
  const r = aplicarSecao(base(), secao, campos);
  return r.ok ? "" : r.erros.join(" ");
};
const item = (extra: Record<string, string> = {}) => ({
  titulo: "Destaques",
  "itens.0.foto": "https://example.com/pizza.webp",
  "itens.0.titulo": "Pizza fictícia",
  ...extra,
});

describe("preço", () => {
  it("lê o que as pessoas digitam e recusa o resto", () => {
    for (const [v, c] of [
      ["39,90", 3990],
      ["R$ 1.234,5", 123450],
      ["39", 3900],
    ] as const)
      assert.equal(lerPreco(v), c, v);
    for (const v of ["39.90", "grátis", "-5", ""])
      assert.ok(Number.isNaN(lerPreco(v)), v);
    assert.equal(escreverPreco(123450), "1.234,50");
  });
});

describe("vitrine", () => {
  // 1º de janeiro de 2027 é sexta-feira (5).
  const as = (h: string) => new Date(`${h}:00-03:00`);
  const quantos = (cfg: ConfiguracaoDoSite, h: string) =>
    destaquesDeHoje(cfg, as(h)).length;
  it("sem link próprio, vai para o pedido", () => {
    const [d] = destaquesDeHoje(
      aplicar("vitrine", item()),
      as("2027-01-01T19:00"),
    );
    assert.equal(d.destino, "https://example.com/");
  });
  it("aparece só nos dias marcados, e a noite vai até as 5h", () => {
    const cfg = aplicar("vitrine", item({ "itens.0.dia5": "sim" }));
    assert.equal(quantos(cfg, "2027-01-01T19:00"), 1);
    assert.equal(quantos(cfg, "2027-01-02T00:40"), 1);
    assert.equal(quantos(cfg, "2027-01-02T19:00"), 0);
  });
  it("some depois da data final e quando escondido", () => {
    const cfg = aplicar("vitrine", item({ "itens.0.ate": "2027-01-01" }));
    assert.equal(quantos(cfg, "2027-01-01T22:00"), 1);
    assert.equal(quantos(cfg, "2027-01-02T18:00"), 0);
    assert.equal(
      quantos(
        aplicar("vitrine", item({ "itens.0.oculto": "sim" })),
        "2027-01-01T19:00",
      ),
      0,
    );
  });
  it("recusa preço ilegível, preço cheio menor, falta de foto e link perigoso", () => {
    const erros = (extra: Record<string, string>) =>
      errosDe("vitrine", item(extra));
    assert.equal(erros({ "itens.0.preco": "39,90" }), "");
    assert.match(erros({ "itens.0.preco": "barato" }), /preço/);
    assert.match(
      erros({ "itens.0.preco": "39,90", "itens.0.precoAntes": "30" }),
      /maior/,
    );
    assert.match(erros({ "itens.0.foto": "" }), /foto/);
    assert.match(erros({ "itens.0.link": "javascript:alert(1)" }), /endereço/);
  });
});

describe("botões livres", () => {
  it("uma linha por opção, e telefone vira WhatsApp", () => {
    assert.deepEqual(
      lerOpcoes(
        "Centro | https://example.com/a\nNorte | (84) 99000-0000",
        "Pedir",
      ),
      [
        { nome: "Centro", link: "https://example.com/a" },
        { nome: "Norte", link: "https://wa.me/5584990000000" },
      ],
    );
    assert.equal(lerOpcoes("https://example.com", "Site")[0].nome, "Site");
  });
  it("recusa botão sem destino e link perigoso", () => {
    const erros = (opcoes: string) =>
      errosDe("botoes", {
        "botoes.0.titulo": "Cardápio",
        "botoes.0.icone": "cardapio",
        "botoes.0.opcoes": opcoes,
      });
    assert.equal(erros("https://example.com"), "");
    assert.match(erros(""), /link/);
    assert.match(erros("Site | javascript:alert(1)"), /endereço/);
  });
});
