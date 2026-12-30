import assert from "node:assert/strict";
import test from "node:test";
import { catalogoCw } from "./schemas";
import { traduzirCatalogoCw } from "./catalogo-externo";

const opcao = (id: number, name: string, price: number, status = "ACTIVE") => ({
  id,
  name,
  status,
  price,
});
const grupo = (alteracoes: object = {}) => ({
  id: 10,
  name: "Escolha seu  sabor",
  status: "ACTIVE",
  choice_type: "SINGLE",
  price_calculation_type: "SUM",
  minimum_quantity: 1,
  maximum_quantity: 1,
  options: [opcao(1, "CALABRESA", 48), opcao(2, "NORDESTINA", 60)],
  ...alteracoes,
});
const item = (alteracoes: object = {}) => ({
  id: 100,
  name: " Pizza Grande ",
  status: "ACTIVE",
  price: 0,
  kind: "regular_item",
  external_code: null,
  promotional_price_active: false,
  promotional_price: null,
  option_groups: [grupo()],
  combo_steps: [],
  ...alteracoes,
});
const traduzir = (itens: object[], categoria: object = {}) =>
  traduzirCatalogoCw(
    catalogoCw.parse({
      categories: [
        { id: 1, name: "Pizzas", status: "ACTIVE", items: itens, ...categoria },
      ],
    }),
  );
const unico = (alteracoes: object = {}) => traduzir([item(alteracoes)])[0];

test("produto ativo vira nome, categoria, preço em centavos e origem estável", () => {
  assert.deepEqual(unico({ price: 38.5, option_groups: [] }), {
    origem: "cardapioweb:100",
    nome: "Pizza Grande",
    categoria: "Pizzas",
    precoCentavos: 3850,
    grupos: [],
    impedimento: null,
  });
});

test("item, categoria, grupo e opção fora de venda não entram", () => {
  assert.deepEqual(traduzir([item({ status: "INACTIVE" })]), []);
  assert.deepEqual(traduzir([item()], { status: "INACTIVE" }), []);
  assert.deepEqual(traduzir([item({ status: "MISSING" })]), []);
  const produto = unico({
    price: 38,
    option_groups: [
      grupo({
        options: [
          opcao(1, "Goiaba", 0),
          opcao(2, "Maracujá", 0, "MISSING"),
          opcao(3, "Uva", 0, "INACTIVE"),
        ],
      }),
      grupo({ id: 11, status: "INACTIVE" }),
      grupo({
        id: 12,
        minimum_quantity: 0,
        options: [opcao(4, "Parmesão", 5, "INACTIVE")],
      }),
    ],
  });
  assert.equal(produto.impedimento, null);
  assert.deepEqual(
    produto.grupos.map((g) => g.opcoes.map((o) => o.nome)),
    [["Goiaba"]],
  );
});

test("sabor pela média com repetição aceita um ou dois sabores", () => {
  const [g] = unico({
    option_groups: [
      grupo({
        choice_type: "SUMMABLE",
        price_calculation_type: "MEAN",
        maximum_quantity: 2,
      }),
    ],
  }).grupos;
  assert.deepEqual(
    [g.nome, g.calculo, g.minimo, g.maximo],
    ["Escolha seu sabor", "MEDIA", 1, 2],
  );
  assert.deepEqual(
    g.opcoes.map((o) => o.precoCentavos),
    [4800, 6000],
  );
});

test("duas metades somadas viram média do preço inteiro, com um ou dois sabores", () => {
  const produto = unico({
    option_groups: [
      grupo({
        choice_type: "SUMMABLE",
        minimum_quantity: 2,
        maximum_quantity: 2,
        options: [opcao(1, "CALABRESA", 21.5), opcao(2, "FILÉ", 27.5)],
      }),
    ],
  });
  const [g] = produto.grupos;
  assert.equal(produto.impedimento, null);
  assert.deepEqual([g.calculo, g.minimo, g.maximo], ["MEDIA", 1, 2]);
  assert.deepEqual(
    g.opcoes.map((o) => o.precoCentavos),
    [4300, 5500],
  );
});

test("limite maior que as opções à venda é ajustado sem mudar o preço", () => {
  const [g] = unico({
    price: 38,
    option_groups: [
      grupo({
        choice_type: "MULTIPLE",
        minimum_quantity: 0,
        maximum_quantity: 10,
      }),
    ],
  }).grupos;
  assert.deepEqual([g.calculo, g.minimo, g.maximo], ["SOMA", 0, 2]);
});

test("a mesma opção em dois grupos do produto recebe identificadores diferentes", () => {
  const produto = unico({ option_groups: [grupo(), grupo({ id: 11 })] });
  const ids = produto.grupos.flatMap((g) => [
    g.id,
    ...g.opcoes.map((o) => o.id),
  ]);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => id.startsWith("ext:")));
});

test("o que o PDV não reproduz fica de fora com o motivo", () => {
  const motivo = (alteracoes: object) => unico(alteracoes).impedimento ?? "";
  assert.match(
    motivo({ promotional_price_active: true, promotional_price: 34.9 }),
    /promocional/,
  );
  assert.match(motivo({ kind: "combo" }), /combo/i);
  assert.match(
    motivo({ option_groups: [grupo({ price_calculation_type: "MAX" })] }),
    /cálculo/,
  );
  assert.match(
    motivo({
      option_groups: [
        grupo({
          choice_type: "SUMMABLE",
          minimum_quantity: 0,
          maximum_quantity: 5,
        }),
      ],
    }),
    /repetir/,
  );
  assert.match(
    motivo({
      option_groups: [grupo({ options: [opcao(1, "Goiaba", 0, "MISSING")] })],
    }),
    /opç/,
  );
  assert.match(motivo({ option_groups: [] }), /preço/);
});
