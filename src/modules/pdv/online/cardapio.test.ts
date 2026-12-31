import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ProdutoPdv } from "../types";
import type { AreaEntrega } from "../entrega-types";
import {
  areaDoBairro,
  categoriasDaLoja,
  chaveOpcao,
  chaveProduto,
  coberturaPublica,
  montarCardapio,
  nomeBonito,
} from "./cardapio";

const sabor = (id: string, nome: string, precoCentavos: number) => ({
  id,
  nome,
  precoCentavos,
  fichaId: "segredo-da-ficha",
});
const grande: ProdutoPdv = {
  id: "g",
  nome: "Pizza Grande 8 Fatias (até 2 sabores)",
  categoria: "Pizzas",
  precoCentavos: 0,
  codigo: "PG",
  grupos: [
    {
      id: "sab",
      nome: "Escolha seu sabor",
      minimo: 1,
      maximo: 2,
      calculo: "MEDIA",
      opcoes: [
        sabor("cal", "CALABRESA", 4800),
        sabor("fra", "FRANGO COM CATUPIRY", 5400),
      ],
    },
    {
      id: "bor",
      nome: "BORDA RECHEADA",
      minimo: 1,
      maximo: 1,
      calculo: "SOMA",
      opcoes: [
        sabor("tra", "borda tradicional (sem recheio)", 0),
        sabor("cat", "borda catupiry", 1200),
      ],
    },
  ],
};
const coca: ProdutoPdv = {
  id: "coca",
  nome: "Coca-Cola 350 ml",
  categoria: "Bebidas",
  precoCentavos: 700,
  codigo: "",
  grupos: [],
};
const combo: ProdutoPdv = { ...coca, id: "combo", categoria: "Combos" };
const montar = (troca: Partial<Parameters<typeof montarCardapio>[0]> = {}) =>
  montarCardapio({
    produtos: [coca, combo, grande],
    categorias: [
      { nome: "Pizzas", visivel: true },
      { nome: "Combos", visivel: false },
    ],
    destaques: [],
    emFalta: [],
    vitrine: [],
    ...troca,
  });

describe("cardápio público", () => {
  test("respeita ordem e visibilidade das categorias; a nova entra no fim", () => {
    assert.deepEqual(
      montar().categorias.map((c) => c.nome),
      ["Pizzas", "Bebidas"],
    );
  });
  test("não entrega ficha, código nem outro dado interno", () => {
    const texto = JSON.stringify(montar());
    assert.ok(!texto.includes("segredo-da-ficha"));
    assert.ok(!texto.includes("PG"));
    assert.ok(!texto.includes("fichaId"));
  });
  test("preço 'a partir de' soma as escolhas obrigatórias mais baratas", () => {
    const pizza = montar().categorias[0].produtos[0];
    assert.equal(pizza.precoCentavos, 4800);
    assert.equal(pizza.aPartir, true);
    const bebida = montar().categorias[1].produtos[0];
    assert.equal(bebida.precoCentavos, 700);
    assert.equal(bebida.aPartir, false);
  });
  test("foto e descrição do sabor servem a todos os tamanhos, pelo nome", () => {
    const pequena: ProdutoPdv = {
      ...grande,
      id: "p",
      grupos: [
        {
          ...grande.grupos[0],
          id: "sab-p",
          maximo: 1,
          opcoes: [sabor("cal-p", "Calabresa ", 2900)],
        },
      ],
    };
    const c = montar({
      produtos: [grande, pequena],
      vitrine: [
        {
          chave: chaveOpcao("Calabresa"),
          descricao: "Calabresa, cebola fininha e mussarela",
          arquivoId: "arq1",
        },
        { chave: chaveProduto("g"), descricao: "Oito fatias", arquivoId: null },
      ],
    });
    const [g, p] = c.categorias[0].produtos;
    assert.equal(g.descricao, "Oito fatias");
    assert.equal(g.grupos[0].opcoes[0].foto, "arq1");
    assert.equal(p.grupos[0].opcoes[0].foto, "arq1");
    assert.equal(
      p.grupos[0].opcoes[0].descricao,
      "Calabresa, cebola fininha e mussarela",
    );
  });
  test("sabor sem foto própria não aparece com a foto da pizza inteira", () => {
    const vitrine = [
      { chave: chaveProduto("g"), descricao: "", arquivoId: "pizza" },
    ];
    const opcaoId = grande.grupos[0].opcoes[0].id;
    const [d] = montar({
      vitrine,
      destaques: [{ produtoId: "g", opcaoId }],
    }).destaques;
    assert.equal(d.opcaoId, opcaoId);
    assert.equal(d.foto, null);
  });
  test("item em falta aparece marcado e sai do cálculo de 'a partir de'", () => {
    const pizza = montar({ emFalta: [chaveOpcao("calabresa")] }).categorias[0]
      .produtos[0];
    assert.equal(pizza.grupos[0].opcoes[0].emFalta, true);
    assert.equal(pizza.emFalta, false);
    assert.equal(pizza.precoCentavos, 5400);
  });
  test("produto sem opção obrigatória disponível fica em falta", () => {
    const pizza = montar({
      emFalta: [chaveOpcao("calabresa"), chaveOpcao("frango com catupiry")],
    }).categorias[0].produtos[0];
    assert.equal(pizza.emFalta, true);
  });
  test("destaque de sabor traz o preço do sabor no tamanho escolhido", () => {
    const c = montar({
      destaques: [
        { produtoId: "g", opcaoId: "fra" },
        { produtoId: "coca", opcaoId: null },
        { produtoId: "sumiu", opcaoId: null },
        { produtoId: "g", opcaoId: "sumiu" },
        { produtoId: "combo", opcaoId: null },
      ],
    });
    assert.deepEqual(
      c.destaques.map((d) => [d.nome, d.precoCentavos]),
      [
        ["Frango com catupiry", 5400],
        ["Coca-Cola 350 ml", 700],
      ],
    );
  });
  test("nome todo em maiúsculas vira texto comum; os outros ficam como estão", () => {
    assert.equal(nomeBonito("FILÉ A GORGONZOLA"), "Filé a gorgonzola");
    assert.equal(nomeBonito("Coca-Cola 1,5 L"), "Coca-Cola 1,5 L");
    assert.equal(nomeBonito("borda catupiry"), "Borda catupiry");
  });
});

const area = (troca: Partial<AreaEntrega>): AreaEntrega => ({
  id: "a",
  versao: 1,
  nome: "Área",
  cidade: "Mossoró",
  uf: "RN",
  bairros: [],
  freteCentavos: 600,
  prazoMinutos: 40,
  ativa: true,
  atualizadoEm: "2026-12-30T00:00:00.000Z",
  ...troca,
});
describe("taxa pelo bairro", () => {
  const areas = [
    area({ id: "perto", bairros: ["Nova Betânia", "Centro"] }),
    area({ id: "longe", bairros: ["Abolição IV"], freteCentavos: 1400 }),
    area({ id: "parada", bairros: ["Santo Antônio"], ativa: false }),
  ];
  test("acha a área sem depender de acento ou maiúscula", () => {
    assert.equal(areaDoBairro(areas, " nova betania ")?.id, "perto");
    assert.equal(areaDoBairro(areas, "Abolicao IV")?.id, "longe");
  });
  test("bairro sem área ou de área desativada não é atendido", () => {
    assert.equal(areaDoBairro(areas, "Santo Antônio"), null);
    assert.equal(areaDoBairro(areas, "Longe Demais"), null);
  });
  test("área sem bairros cobre o resto da cidade, sem passar na frente", () => {
    const todas = [area({ id: "resto", freteCentavos: 900 }), ...areas];
    assert.equal(areaDoBairro(todas, "Centro")?.id, "perto");
    assert.equal(areaDoBairro(todas, "Qualquer Outro")?.id, "resto");
  });
  test("cobertura pública lista bairros em ordem, com taxa e prazo", () => {
    const c = coberturaPublica(areas);
    assert.deepEqual(
      c.bairros.map((b) => [b.nome, b.freteCentavos, b.prazoMinutos]),
      [
        ["Abolição IV", 1400, 40],
        ["Centro", 600, 40],
        ["Nova Betânia", 600, 40],
      ],
    );
    assert.equal(c.outros, null);
    assert.ok(!JSON.stringify(c).includes("perto"));
  });
});

test("a lista para configurar segue o catálogo e guarda a ordem escolhida", () => {
  const p = (categoria: string) => ({ categoria });
  assert.deepEqual(
    categoriasDaLoja(
      [p("Bebidas"), p("Pizzas"), p("Massas"), p("Pizzas")],
      [
        { nome: "Pizzas", visivel: true },
        { nome: "Saiu do catálogo", visivel: true },
        { nome: "Bebidas", visivel: false },
      ],
    ),
    [
      { nome: "Pizzas", visivel: true },
      { nome: "Bebidas", visivel: false },
      { nome: "Massas", visivel: true },
    ],
  );
});
