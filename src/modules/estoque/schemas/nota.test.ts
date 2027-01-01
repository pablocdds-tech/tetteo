import assert from "node:assert/strict";
import { test } from "node:test";

import { previaDoItem } from "./nota";

/**
 * A prévia do item da nota tem de dizer o que o banco vai gravar.
 */

test("10 peças de 2,5 kg por R$ 289: entram 25 kg a R$ 11,56/kg — não 250 kg a R$ 1,156", () => {
  // O fator chega do cadastro com ponto ("2.5") ou com vírgula ("2,5").
  for (const fator of ["2.5", "2,5", "2.50", "2,5000"]) {
    const previa = previaDoItem("10", fator, "289");
    assert.ok(previa, fator);
    assert.equal(previa.baseMilesimos, 25_000, `fator ${fator}`);
    assert.equal(previa.custoUnitarioExato, 115_600, `fator ${fator}`);
  }
});

test("direto na unidade base, o fator é 1 — informado, vazio ou ilegível", () => {
  for (const fator of ["1", "", "outra"]) {
    const previa = previaDoItem("12,5", fator, "425,00");
    assert.equal(previa?.baseMilesimos, 12_500);
    assert.equal(previa?.custoUnitarioExato, 340_000);
  }
});

test("milhar com ponto e decimal com vírgula são lidos como no servidor", () => {
  const previa = previaDoItem("2", "10", "1.234,56");
  assert.equal(previa?.baseMilesimos, 20_000);
  // 1234,56 ÷ 20 = 61,728
  assert.equal(previa?.custoUnitarioExato, 617_280);
});

test("fator fracionado pequeno: 24 porções de 80 g", () => {
  const previa = previaDoItem("24", "0,08", "96");
  assert.equal(previa?.baseMilesimos, 1_920);
  assert.equal(previa?.custoUnitarioExato, 500_000);
});

test("sem quantidade não há prévia; sem valor, há a quantidade sem o custo", () => {
  assert.equal(previaDoItem("", "2,5", "289"), null);
  assert.equal(previaDoItem("0", "2,5", "289"), null);
  assert.equal(previaDoItem("abc", "2,5", "289"), null);
  assert.deepEqual(previaDoItem("10", "2,5", ""), {
    baseMilesimos: 25_000,
    custoUnitarioExato: null,
  });
});
