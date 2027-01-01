import assert from "node:assert/strict";
import { test } from "node:test";

import {
  agruparPerdas,
  montarMotivo,
  motivoDoTexto,
  type PerdaParaAgrupar,
} from "./perdas";

const perda = (p: Partial<PerdaParaAgrupar> = {}): PerdaParaAgrupar => ({
  tipo: "PERDA",
  milesimos: 1_000,
  custoExato: 340_000,
  motivo: "Validade",
  insumoId: "mussarela",
  insumo: "Mussarela",
  unidade: "kg",
  local: "Câmara fria",
  dia: "2027-01-04",
  ...p,
});

test("o motivo é gravado como 'Motivo: observação'", () => {
  assert.equal(montarMotivo("Validade", null), "Validade");
  assert.equal(montarMotivo("Validade", "  "), "Validade");
  assert.equal(
    montarMotivo("Outro", " freezer  desligou\nà noite "),
    "Outro: freezer desligou à noite",
  );
  assert.equal(montarMotivo("Outro", "x".repeat(400)).length, 200);
});

test("o motivo volta do texto gravado — e o texto antigo vira o próprio motivo", () => {
  assert.equal(motivoDoTexto("Validade: venceu dia 2"), "Validade");
  assert.equal(motivoDoTexto("Validade"), "Validade");
  assert.equal(motivoDoTexto(null), "Sem motivo");
  assert.equal(motivoDoTexto("   "), "Sem motivo");
  assert.equal(motivoDoTexto("câmara descongelou"), "câmara descongelou");
  assert.equal(
    motivoDoTexto("Perda extraordinária na produção: Carne de sol"),
    "Perda extraordinária na produção",
  );
});

test("soma por dia, produto, lugar, tipo e motivo, em centavos", () => {
  const r = agruparPerdas([
    perda(), // R$ 34,00
    perda({
      milesimos: 500,
      motivo: "Validade: venceu ontem",
      dia: "2027-01-05",
    }), // 17,00
    perda({
      tipo: "QUEBRA",
      insumoId: "refri",
      insumo: "Refrigerante",
      unidade: "un",
      milesimos: 3_000,
      custoExato: 30_000,
      motivo: "Queda ou acidente",
      local: "Bar",
      dia: "2027-01-05",
    }), // 9,00
    perda({ tipo: "CONSUMO_INTERNO", milesimos: 200, motivo: null }), // 6,80
  ]);

  assert.equal(r.totalCentavos, 6_680);
  assert.equal(r.registros, 4);

  assert.deepEqual(
    r.porDia.map((g) => [g.chave, g.centavos]),
    [
      ["2027-01-04", 4_080],
      ["2027-01-05", 2_600],
    ],
    "por dia sai na ordem do calendário",
  );
  assert.deepEqual(
    r.porProduto.map((g) => [g.rotulo, g.centavos, g.milesimos, g.unidade]),
    [
      ["Mussarela", 5_780, 1_700, "kg"],
      ["Refrigerante", 900, 3_000, "un"],
    ],
  );
  assert.deepEqual(
    r.porLugar.map((g) => [g.rotulo, g.centavos]),
    [
      ["Câmara fria", 5_780],
      ["Bar", 900],
    ],
  );
  assert.deepEqual(
    r.porTipo.map((g) => [g.rotulo, g.centavos, g.registros]),
    [
      ["Perda", 5_100, 2],
      ["Quebra", 900, 1],
      ["Consumo interno", 680, 1],
    ],
  );
  assert.deepEqual(
    r.porMotivo.map((g) => [g.rotulo, g.centavos]),
    [
      ["Validade", 5_100],
      ["Queda ou acidente", 900],
      ["Sem motivo", 680],
    ],
  );
  // 51,00 ÷ 66,80
  assert.equal(r.porMotivo[0].participacaoBps, 7635);
  // Cada corte soma o mesmo total.
  for (const grupos of [
    r.porDia,
    r.porProduto,
    r.porLugar,
    r.porTipo,
    r.porMotivo,
  ]) {
    assert.equal(
      grupos.reduce((s, g) => s + g.centavos, 0),
      r.totalCentavos,
    );
  }
});

test("só saída real entra: transferência, ajuste e produção ficam de fora", () => {
  const r = agruparPerdas([
    perda(),
    perda({ tipo: "TRANSFERENCIA" }),
    perda({ tipo: "AJUSTE" }),
    perda({ tipo: "PRODUCAO_CONSUMO" }),
    perda({ tipo: "VENDA" }),
    perda({ tipo: "DEVOLUCAO" }),
  ]);
  assert.equal(r.totalCentavos, 3_400);
  assert.equal(r.registros, 1);
});

test("o estorno de uma perda (quantidade negativa) abate, e o grupo zerado some", () => {
  const r = agruparPerdas([
    perda({ motivo: "Perda extraordinária na produção: Carne de sol" }),
    perda({
      milesimos: -1_000,
      motivo: "Estorno da produção: lançada em dobro",
      dia: "2027-01-06",
    }),
    perda({ insumoId: "tomate", insumo: "Tomate", custoExato: 60_000 }),
  ]);
  assert.equal(r.totalCentavos, 600);
  assert.equal(r.registros, 1);
  assert.deepEqual(
    r.porProduto.map((g) => g.rotulo),
    ["Tomate"],
  );
});

test("insumo sem custo é contado à parte — perda real que não aparece em R$", () => {
  const r = agruparPerdas([perda({ custoExato: 0 }), perda()]);
  assert.equal(r.semCusto, 1);
  assert.equal(r.totalCentavos, 3_400);
  assert.equal(r.porProduto[0].milesimos, 2_000);
});

test("sem perdas o total é zero e a participação não existe", () => {
  const r = agruparPerdas([]);
  assert.equal(r.totalCentavos, 0);
  assert.deepEqual(r.porMotivo, []);
  const soSemCusto = agruparPerdas([perda({ custoExato: 0 })]);
  assert.equal(soSemCusto.porTipo[0].participacaoBps, null);
});
