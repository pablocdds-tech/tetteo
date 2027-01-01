import assert from "node:assert/strict";
import { test } from "node:test";

import { ehDataSemHora, formatadorDaLoja } from "./datas";

const loja = formatadorDaLoja("America/Fortaleza");

test("a hora é a da loja, não a do servidor", () => {
  // 01:25 UTC de 1º/jan são 22:25 de 31/dez em Mossoró.
  const contagem = new Date("2027-01-01T01:25:00Z");
  assert.equal(loja.diaEHora(contagem), "31/12 22:25");
  assert.equal(loja.dia(contagem), "31/12");
  assert.equal(loja.diaComAno(contagem), "31/12/2026");
});

test("data sem hora fica no dia em que foi gravada — não volta para a véspera", () => {
  // "Chegou em 05/01": gravada como meia-noite.
  const nota = new Date("2027-01-05T00:00:00Z");
  assert.equal(ehDataSemHora(nota), true);
  assert.equal(loja.dia(nota), "05/01");
  assert.equal(loja.diaComAno(nota), "05/01/2027");
  // Sem hora informada, nenhuma hora inventada.
  assert.equal(loja.diaEHora(nota), "05/01");
});

test("um instante de verdade não é confundido com data sem hora", () => {
  assert.equal(ehDataSemHora(new Date("2027-01-05T00:00:01Z")), false);
  assert.equal(ehDataSemHora(new Date("2027-01-05T03:00:00Z")), false);
  // Meia-noite DA LOJA (03:00 UTC) é um instante: sai no dia certo.
  assert.equal(loja.diaEHora(new Date("2027-01-05T03:00:00Z")), "05/01 00:00");
});

test("outro fuso, outro relógio", () => {
  const manaus = formatadorDaLoja("America/Manaus");
  assert.equal(
    manaus.diaEHora(new Date("2027-01-01T01:25:00Z")),
    "31/12 21:25",
  );
});
