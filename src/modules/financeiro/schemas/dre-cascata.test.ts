import { strict as assert } from "node:assert";
import { test } from "node:test";

import { montarDre, type MovimentoDre } from "./dre";
import { mesDe, montarCascata, periodoAnterior } from "./dre-cascata";

const m = (
  valor: number,
  nome: string,
  grupoDre: MovimentoDre["categoria"] extends infer C
    ? C extends { grupoDre: infer G }
      ? G
      : never
    : never,
): MovimentoDre => ({ valor, categoria: { nome, grupoDre } });

const atual = montarDre(
  [
    m(10000, "Salão", "RECEITA"),
    m(500, "Taxa de cartão", "DEDUCAO"),
    m(3000, "Folha", "PESSOAL"),
    m(1500, "Aluguel", "OCUPACAO"),
    m(200, "Juros", "FINANCEIRA"),
    m(3400, "Fornecedores", "MERCADORIA"),
  ],
  0,
);
const anterior = montarDre(
  [m(8000, "Salão", "RECEITA"), m(2800, "Folha", "PESSOAL")],
  0,
);
const valor = (linhas: ReturnType<typeof montarCascata>, chave: string) =>
  linhas.find((l) => l.chave === chave)!.valor;

test("sem CMV, lucro bruto e resultados ficam indefinidos — nunca 'CMV zero'", () => {
  const c = montarCascata(atual, anterior, null);
  assert.deepEqual(
    c.map((l) => l.chave),
    [
      "receita",
      "deducoes",
      "receita-liquida",
      "cmv",
      "lucro-bruto",
      "pessoal",
      "ocupacao",
      "operacional",
      "resultado-operacional",
      "financeiras",
      "resultado",
    ],
  );
  assert.equal(valor(c, "receita"), 10000);
  assert.equal(valor(c, "receita-liquida"), 9500);
  assert.equal(valor(c, "cmv"), null);
  assert.equal(valor(c, "lucro-bruto"), null);
  assert.equal(valor(c, "resultado-operacional"), null);
  assert.equal(valor(c, "resultado"), null);
  assert.equal(valor(c, "pessoal"), 3000);
  // Compra de mercadoria não entra em linha nenhuma.
  assert.ok(!c.some((l) => l.valor === 3400));
});

test("CMV indisponível ou sem valor também não vira zero", () => {
  for (const cmv of [
    { centavos: null, tipo: "ESTIMADO" as const, rotulo: "x" },
    { centavos: 0, tipo: "INDISPONIVEL" as const, rotulo: "x" },
  ])
    assert.equal(valor(montarCascata(atual, anterior, cmv), "resultado"), null);
});

test("com CMV a cascata fecha: 9.500 − 3.800 − 4.500 − 200 = 1.000", () => {
  const c = montarCascata(atual, anterior, {
    centavos: 380000,
    tipo: "REAL",
    rotulo: "CMV real",
  });
  assert.equal(valor(c, "cmv"), 3800);
  assert.equal(valor(c, "lucro-bruto"), 5700);
  assert.equal(valor(c, "resultado-operacional"), 1200);
  assert.equal(valor(c, "resultado"), 1000);
  assert.equal(c.find((l) => l.chave === "cmv")!.percentual, 38);
  assert.equal(c.find((l) => l.chave === "resultado")!.percentual, 10);
});

test("comparação com o período anterior por linha e por categoria", () => {
  const c = montarCascata(atual, anterior, null);
  const pessoal = c.find((l) => l.chave === "pessoal")!;
  assert.equal(pessoal.anterior, 2800);
  assert.equal(pessoal.filhos![0].anterior, 2800);
  const ocupacao = c.find((l) => l.chave === "ocupacao")!;
  assert.equal(ocupacao.anterior, 0);
  assert.equal(ocupacao.filhos![0].anterior, null);
  assert.equal(c[0].anterior, 8000);
});

test("mês e período anterior", () => {
  assert.deepEqual(mesDe("2028-02-10"), {
    de: "2028-02-01",
    ate: "2028-02-29",
  });
  assert.deepEqual(periodoAnterior("2027-01-01", "2027-01-31"), {
    de: "2026-12-01",
    ate: "2026-12-31",
  });
  assert.deepEqual(periodoAnterior("2027-03-01", "2027-03-31"), {
    de: "2027-02-01",
    ate: "2027-02-28",
  });
  assert.deepEqual(periodoAnterior("2027-01-10", "2027-01-16"), {
    de: "2027-01-03",
    ate: "2027-01-09",
  });
});
