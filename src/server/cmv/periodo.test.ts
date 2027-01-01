import assert from "node:assert/strict";
import { test } from "node:test";

import {
  andamentoDoPeriodo,
  anoAte,
  CALENDARIO_PADRAO,
  diaDeOperacao,
  diasEntre,
  inicioDoDia,
  mesAnterior,
  mesDoDia,
  periodoEntre,
  semanaAnterior,
  semanaDe,
  semanaDoDia,
  somarDias,
  ultimasSemanas,
  type Calendario,
} from "./periodo";

/**
 * Fortaleza está três horas atrás do UTC, sem horário de verão. Os instantes
 * abaixo estão escritos em UTC para o teste dar o mesmo resultado em
 * qualquer servidor.
 */
const cal = CALENDARIO_PADRAO;

test("o dia de operação só vira na hora de corte", () => {
  // 0h30 de segunda, 4 de janeiro de 2027, em Mossoró = 3h30 UTC.
  assert.equal(
    diaDeOperacao(new Date("2027-01-04T03:30:00Z"), cal),
    "2027-01-03",
  );
  // 3h59 ainda é domingo.
  assert.equal(
    diaDeOperacao(new Date("2027-01-04T06:59:00Z"), cal),
    "2027-01-03",
  );
  // 4h00 em ponto já é segunda.
  assert.equal(
    diaDeOperacao(new Date("2027-01-04T07:00:00Z"), cal),
    "2027-01-04",
  );
});

test("SEMANA COM PEDIDOS APÓS A MEIA-NOITE: a madrugada fica na semana que fechou", () => {
  // Pedido à 1h15 da segunda, 4 de janeiro. A semana começa na segunda.
  const pedido = new Date("2027-01-04T04:15:00Z");
  const semana = semanaDe(pedido, cal);

  assert.equal(semana.primeiroDia, "2026-12-28");
  assert.equal(semana.ultimoDia, "2027-01-03");
  assert.ok(pedido >= semana.inicio && pedido < semana.fim);

  // O primeiro pedido depois do corte abre a semana seguinte.
  const seguinte = semanaDe(new Date("2027-01-04T07:00:00Z"), cal);
  assert.equal(seguinte.primeiroDia, "2027-01-04");
  assert.equal(seguinte.inicio.getTime(), semana.fim.getTime());
});

test("os limites da semana são instantes no fuso da loja", () => {
  const semana = semanaDoDia("2027-01-06", cal);
  // Segunda 4h em Fortaleza = 7h UTC.
  assert.equal(semana.inicio.toISOString(), "2027-01-04T07:00:00.000Z");
  assert.equal(semana.fim.toISOString(), "2027-01-11T07:00:00.000Z");
  assert.equal(semana.rotulo, "04/01 a 10/01");
});

test("o primeiro dia da semana é configurável", () => {
  const domingo: Calendario = { ...cal, diaInicialDaSemana: 0 };
  const semana = semanaDoDia("2027-01-06", domingo);
  assert.equal(semana.primeiroDia, "2027-01-03");
  assert.equal(semana.ultimoDia, "2027-01-09");

  const quinta: Calendario = { ...cal, diaInicialDaSemana: 4 };
  assert.equal(semanaDoDia("2027-01-06", quinta).primeiroDia, "2026-12-31");
});

test("a hora de corte é configurável", () => {
  const meiaNoite: Calendario = { ...cal, horaDeCorte: "00:00" };
  assert.equal(
    diaDeOperacao(new Date("2027-01-04T03:30:00Z"), meiaNoite),
    "2027-01-04",
  );
  assert.equal(
    inicioDoDia("2027-01-04", meiaNoite).toISOString(),
    "2027-01-04T03:00:00.000Z",
  );
});

test("fuso com horário de verão acerta a virada", () => {
  // Nova York saiu do horário de verão em 7 de novembro de 2027.
  const ny: Calendario = { ...cal, fuso: "America/New_York" };
  assert.equal(
    inicioDoDia("2027-11-06", ny).toISOString(),
    "2027-11-06T08:00:00.000Z",
  );
  assert.equal(
    inicioDoDia("2027-11-08", ny).toISOString(),
    "2027-11-08T09:00:00.000Z",
  );
});

test("as semanas encostam uma na outra, sem buraco e sem sobra", () => {
  const semanas = ultimasSemanas(new Date("2027-01-06T15:00:00Z"), cal, 12);
  assert.equal(semanas.length, 12);
  assert.equal(semanas[11].primeiroDia, "2027-01-04");
  for (let i = 1; i < semanas.length; i++) {
    assert.equal(semanas[i].inicio.getTime(), semanas[i - 1].fim.getTime());
    assert.equal(
      semanas[i].primeiroDia,
      somarDias(semanas[i - 1].ultimoDia, 1),
    );
  }
  assert.equal(
    semanaAnterior(semanas[11], cal).primeiroDia,
    semanas[10].primeiroDia,
  );
});

test("o mês é o mês do calendário, com a virada na hora de corte", () => {
  const janeiro = mesDoDia("2027-01-15", cal);
  assert.equal(janeiro.primeiroDia, "2027-01-01");
  assert.equal(janeiro.ultimoDia, "2027-01-31");
  assert.equal(janeiro.rotulo, "janeiro de 2027");
  assert.equal(janeiro.inicio.toISOString(), "2027-01-01T07:00:00.000Z");
  assert.equal(janeiro.fim.toISOString(), "2027-02-01T07:00:00.000Z");

  const dezembro = mesAnterior(janeiro, cal);
  assert.equal(dezembro.primeiroDia, "2026-12-01");
  assert.equal(dezembro.fim.getTime(), janeiro.inicio.getTime());

  // Fevereiro de ano não bissexto.
  assert.equal(mesDoDia("2027-02-10", cal).ultimoDia, "2027-02-28");
});

test("a virada do ano não quebra a conta dos dias", () => {
  assert.equal(somarDias("2026-12-31", 1), "2027-01-01");
  assert.equal(somarDias("2027-03-01", -1), "2027-02-28");
  assert.equal(diasEntre("2026-12-28", "2027-01-03"), 7);

  const ano = anoAte(new Date("2027-01-06T15:00:00Z"), cal);
  assert.equal(ano.primeiroDia, "2027-01-01");
  assert.equal(ano.ultimoDia, "2027-01-06");
});

test("período personalizado recusa fim antes do começo", () => {
  assert.throws(() => periodoEntre("2027-01-10", "2027-01-01", cal));
  const p = periodoEntre("2027-01-01", "2027-01-10", cal);
  assert.equal(diasEntre(p.primeiroDia, p.ultimoDia), 10);
});

test("um período em andamento não é um período encerrado", () => {
  const semana = semanaDoDia("2027-01-06", cal);
  assert.equal(
    andamentoDoPeriodo(semana, new Date("2027-01-06T15:00:00Z")),
    "EM_ANDAMENTO",
  );
  assert.equal(
    andamentoDoPeriodo(semana, new Date("2027-01-11T07:00:00Z")),
    "ENCERRADO",
  );
  assert.equal(
    andamentoDoPeriodo(semana, new Date("2027-01-01T00:00:00Z")),
    "FUTURO",
  );
});
