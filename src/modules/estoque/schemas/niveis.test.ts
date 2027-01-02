import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classificarNivel,
  faltaParaOMinimo,
  sobraDoMaximo,
  type Medida,
} from "./niveis";

const medida = (
  saldo: number | null,
  minimo: number | null,
  maximo: number | null = null,
): Medida => ({
  saldoMilesimos: saldo,
  minimoMilesimos: minimo,
  maximoMilesimos: maximo,
});

test("as fronteiras do mínimo: um quarto é baixo, menos que isso é crítico", () => {
  assert.equal(classificarNivel(medida(2_499, 10_000)), "CRITICO");
  assert.equal(classificarNivel(medida(2_500, 10_000)), "BAIXO");
  assert.equal(classificarNivel(medida(9_999, 10_000)), "BAIXO");
  assert.equal(classificarNivel(medida(10_000, 10_000)), "ADEQUADO");
});

test("zerado e negativo são críticos", () => {
  assert.equal(classificarNivel(medida(0, 1)), "CRITICO");
  assert.equal(classificarNivel(medida(-3_000, 10_000)), "CRITICO");
});

test("no máximo ainda cabe; um grama a mais é excesso", () => {
  assert.equal(classificarNivel(medida(20_000, 5_000, 20_000)), "ADEQUADO");
  assert.equal(classificarNivel(medida(20_001, 5_000, 20_000)), "EXCESSO");
  assert.equal(classificarNivel(medida(20_001, null, 20_000)), "EXCESSO");
});

test("mínimo que passou do máximo: avisa a falta, não o excesso", () => {
  assert.equal(classificarNivel(medida(15_000, 30_000, 10_000)), "BAIXO");
});

test("ausência não é tranquilidade", () => {
  assert.equal(classificarNivel(medida(null, 5_000)), "SEM_SALDO");
  assert.equal(classificarNivel(medida(0, null)), "SEM_REGRA");
  assert.equal(classificarNivel(medida(0, null, 20_000)), "SEM_REGRA");
});

test("falta e sobra: mussarela com 4 de 10 kg, e saldo negativo conta como zero", () => {
  assert.equal(faltaParaOMinimo(medida(4_000, 10_000)), 6_000);
  assert.equal(faltaParaOMinimo(medida(-2_000, 10_000)), 10_000);
  assert.equal(faltaParaOMinimo(medida(null, 10_000)), 0);
  assert.equal(faltaParaOMinimo(medida(12_000, 10_000)), 0);
  assert.equal(sobraDoMaximo(medida(25_500, 10_000, 20_000)), 5_500);
  assert.equal(sobraDoMaximo(medida(25_500, 10_000)), 0);
});
