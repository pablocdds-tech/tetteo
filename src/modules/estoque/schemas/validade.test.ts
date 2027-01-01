import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classificarValidade,
  dataDoDia,
  diaDaData,
  diaPorExtenso,
  diasAteVencer,
  hojeNaLoja,
  lerDia,
} from "./validade";

const HOJE = "2027-01-10";

test("vencido é o que a data já passou", () => {
  assert.deepEqual(classificarValidade("2027-01-09", HOJE), {
    situacao: "VENCIDO",
    dias: -1,
    texto: "venceu ontem",
  });
  assert.deepEqual(classificarValidade("2027-01-07", HOJE), {
    situacao: "VENCIDO",
    dias: -3,
    texto: "venceu há 3 dias",
  });
});

test("o que vence hoje ainda vale hoje: é vencendo, não vencido", () => {
  assert.deepEqual(classificarValidade(HOJE, HOJE), {
    situacao: "VENCENDO",
    dias: 0,
    texto: "vence hoje",
  });
  assert.equal(classificarValidade("2027-01-11", HOJE).texto, "vence amanhã");
});

test("o sétimo dia ainda é vencendo; o oitavo é depois", () => {
  const setimo = classificarValidade("2027-01-17", HOJE);
  assert.equal(setimo.situacao, "VENCENDO");
  assert.equal(setimo.texto, "vence em 7 dias");
  const oitavo = classificarValidade("2027-01-18", HOJE);
  assert.equal(oitavo.situacao, "DEPOIS");
  assert.equal(oitavo.dias, 8);
});

test("a conta de dias atravessa mês, ano e ano bissexto", () => {
  assert.equal(diasAteVencer("2027-02-01", "2027-01-31"), 1);
  assert.equal(diasAteVencer("2027-01-01", "2026-12-31"), 1);
  assert.equal(diasAteVencer("2028-03-01", "2028-02-28"), 2);
  assert.throws(() => diasAteVencer("12/01/2027", HOJE));
});

test("hoje é o dia da LOJA, não o do servidor", () => {
  // 01:30 UTC do dia 11 ainda é 22:30 do dia 10 em Fortaleza.
  const agora = new Date("2027-01-11T01:30:00Z");
  assert.equal(hojeNaLoja(agora, "America/Fortaleza"), "2027-01-10");
  assert.equal(hojeNaLoja(agora, "UTC"), "2027-01-11");
  // O lote que vence dia 10 ainda não venceu para a loja.
  assert.equal(
    classificarValidade("2027-01-10", hojeNaLoja(agora, "America/Fortaleza"))
      .situacao,
    "VENCENDO",
  );
});

test("ler o dia digitado recusa o que não é data", () => {
  assert.equal(lerDia("2027-01-12"), "2027-01-12");
  assert.equal(lerDia(" 2027-01-12 "), "2027-01-12");
  assert.equal(lerDia("2027-02-31"), null);
  assert.equal(lerDia("12/01/2027"), null);
  assert.equal(lerDia(""), null);
});

test("ida e volta com a coluna de data", () => {
  assert.equal(diaDaData(dataDoDia("2027-01-12")), "2027-01-12");
  assert.equal(diaPorExtenso("2027-01-12"), "12/01/2027");
});
