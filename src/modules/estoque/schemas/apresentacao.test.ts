import assert from "node:assert/strict";
import { test } from "node:test";

import { exemploDeConversao, lerFator, nomeNormalizado } from "./apresentacao";

test("o fator é lido em até quatro casas, sem ponto flutuante", () => {
  assert.deepEqual(lerFator("12"), { ok: true, exato: 120_000, decimal: "12" });
  assert.deepEqual(lerFator("1,5"), {
    ok: true,
    exato: 15_000,
    decimal: "1.5",
  });
  assert.deepEqual(lerFator("0,08"), { ok: true, exato: 800, decimal: "0.08" });
  assert.deepEqual(lerFator("0,0801"), {
    ok: true,
    exato: 801,
    decimal: "0.0801",
  });
  assert.deepEqual(lerFator(" 2,50 "), {
    ok: true,
    exato: 25_000,
    decimal: "2.5",
  });
});

test("fator vazio, zero, negativo, ilegível ou com casas demais é recusado", () => {
  for (const texto of ["", "0", "-2", "abc", "0,00001", "1,23456", "2000000"]) {
    assert.equal(lerFator(texto).ok, false, texto);
  }
});

test("nomes iguais a menos de espaço e maiúscula são o mesmo nome", () => {
  assert.equal(
    nomeNormalizado(" Fardo  C/ 12 "),
    nomeNormalizado("fardo c/ 12"),
  );
  assert.notEqual(
    nomeNormalizado("Fardo c/ 12"),
    nomeNormalizado("Fardo c/ 6"),
  );
});

test("o exemplo é a conta de verdade", () => {
  assert.equal(
    exemploDeConversao("Fardo c/ 12", "12", "UN"),
    "2 × Fardo c/ 12 + 5 un = 29 un",
  );
  assert.equal(
    exemploDeConversao("Porção 80 g", "0.08", "KG"),
    "2 × Porção 80 g + 0,4 kg = 0,56 kg",
  );
  assert.equal(
    exemploDeConversao("Bisnaga 1,5 kg", "1.5", "KG"),
    "2 × Bisnaga 1,5 kg + 0,4 kg = 3,4 kg",
  );
  assert.equal(exemploDeConversao("Nada", "0", "KG"), null);
});
