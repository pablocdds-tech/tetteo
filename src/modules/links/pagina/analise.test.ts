import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dadosParaIA, diagnosticar, juntar, situacaoDaNota } from "./analise";
import { conteudoInicial } from "./inicial";
import { resumir, type Soma } from "./numeros";
import type { ConfiguracaoDoSite } from "./types";

const s = (evento: string, total: number, origem = "instagram", item = "") =>
  ({ evento, origem, item, total }) satisfies Soma;
const pronta = (): ConfiguracaoDoSite => {
  const cfg = conteudoInicial("Casa Fictícia", "Matriz");
  cfg.demonstracao = false;
  cfg.marca.logo = "/foto/logo";
  cfg.heroi = { foto: "https://example.com/f.webp" };
  cfg.lojas[0].horarios = [
    { dia: 5, salao: [{ abre: "18:00", fecha: "23:00" }] },
  ];
  cfg.lojas[0].canais = {
    pedido: { tipo: "outro", url: "https://example.com/" },
    whatsapp: { numero: "84990000000" },
    mapa: "https://example.com/mapa",
  };
  cfg.avaliacoes = [1, 2, 3].map((n) => ({
    id: `a${n}`,
    autor: "Cliente fictício",
    texto: "Ok",
  }));
  cfg.vitrine = {
    titulo: "Hoje",
    itens: [1, 2, 3].map((n) => ({
      id: `d${n}`,
      foto: "https://example.com/p.webp",
      titulo: `Prato ${n}`,
      preco: 3000,
      dias: [],
    })),
  };
  return cfg;
};
const ver = (
  cfg: ConfiguracaoDoSite,
  atual: Soma[] = [],
  anterior: Soma[] = [],
) =>
  diagnosticar({
    cfg,
    publicada: true,
    entrega: { mostrar: true },
    atual: resumir(atual),
    anterior: resumir(anterior),
    agora: new Date("2027-01-01T19:00:00-03:00"),
  });
const ids = (d: ReturnType<typeof ver>) => d.achados.map((a) => a.id);

describe("diagnóstico por regras", () => {
  it("página completa e sem movimento tira nota cheia, só pela montagem", () => {
    const d = ver(pronta());
    assert.deepEqual([d.nota, ids(d), d.temMovimento], [100, [], false]);
  });
  it("página recém-criada aponta o que falta, do mais ao menos importante", () => {
    const d = ver(conteudoInicial("Casa Fictícia", "Matriz"));
    assert.equal(situacaoDaNota(d.nota), "critica");
    assert.ok(ids(d).includes("sem-pedido") && ids(d).includes("sem-horario"));
    const ordem = d.achados.map((a) =>
      ["alta", "media", "baixa"].indexOf(a.prioridade),
    );
    assert.deepEqual(ordem, [...ordem].sort());
  });
  it("com poucas visitas não julga o desempenho", () => {
    assert.deepEqual(ids(ver(pronta(), [s("page_view", 49)])), []);
  });
  it("com movimento, aponta pouco pedido, queda e item parado", () => {
    const d = ver(
      pronta(),
      [
        s("page_view", 100),
        s("order_click", 6),
        s("highlight_click", 4, "instagram", "d1"),
      ],
      [s("page_view", 200), s("order_click", 60)],
    );
    assert.deepEqual(ids(d).sort(), [
      "item-parado",
      "menos-visitas",
      "pedido-caiu",
      "pouco-pedido",
    ]);
  });
});

describe("o que a IA escreve", () => {
  const atual = resumir([
    s("page_view", 90),
    s("page_view", 10, "p:maria"),
    s("order_click", 6),
  ]);
  const vazio = resumir([]);
  const d = ver(pronta(), [s("page_view", 100), s("order_click", 6)]);
  const dados = dadosParaIA(d, atual, vazio, {
    de: "2026-12-03",
    ate: "2027-01-01",
  });
  const ia = (extra: object) => ({
    resumo: "Chega gente, mas poucos tocam em pedir.",
    gargaloId: "pouco-pedido",
    gargalo: "São 6 toques a cada 100 visitas.",
    acoes: [{ id: "pouco-pedido", comoFazer: "Comece pela foto do banner." }],
    ...extra,
  });
  it("não manda o nome do parceiro", () => {
    assert.doesNotMatch(JSON.stringify(dados), /maria/);
    assert.equal(dados.visitasPorOrigem["links de parceiros"], 10);
  });
  it("aproveita o texto, mas a nota e a prioridade continuam das regras", () => {
    const a = juntar(d, dados, ia({}));
    assert.equal(a.nota, d.nota);
    assert.equal(a.porIA, true);
    assert.match(a.gargalo!, /6 toques/);
    const x = a.achados.find((y) => y.id === "pouco-pedido")!;
    assert.deepEqual(
      [x.prioridade, x.comoFazer],
      ["alta", "Comece pela foto do banner."],
    );
  });
  it("descarta número inventado, achado inventado e endereço", () => {
    const a = juntar(
      d,
      dados,
      ia({
        resumo: "Suas vendas podem subir 25%.",
        gargaloId: "inventado",
        acoes: [
          { id: "pouco-pedido", comoFazer: "Veja https://example.com" },
          { id: "inventado", comoFazer: "Faça isto." },
        ],
      }),
    );
    assert.doesNotMatch(a.resumo, /25/);
    assert.equal(a.gargalo, null);
    assert.deepEqual(a.achados, d.achados);
  });
  it("descarta venda, pagamento e outros assuntos que a página não mede", () => {
    for (const resumo of [
      "Você realizou 6 vendas neste período.",
      "Corrija o link quebrado de pagamento.",
      "Você converte menos que o mercado.",
    ])
      assert.notEqual(juntar(d, dados, ia({ resumo })).resumo, resumo);
  });
  it("sem IA, as regras bastam", () => {
    const a = juntar(d, dados, null);
    assert.equal(a.porIA, false);
    assert.ok(a.resumo);
  });
});
