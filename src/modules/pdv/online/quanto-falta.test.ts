import assert from "node:assert/strict";
import { test } from "node:test";
import { quantoFalta } from "./quanto-falta";

const agora = Date.parse("2026-12-30T23:00:00.000Z");
const daqui = (segundos: number) =>
  quantoFalta(new Date(agora + segundos * 1000).toISOString(), agora);

test("conta minutos cheios, para cima", () => {
  assert.deepEqual(daqui(27 * 60), { horas: 0, minutos: 27 });
  assert.deepEqual(daqui(26 * 60 + 1), { horas: 0, minutos: 27 });
  assert.deepEqual(daqui(1), { horas: 0, minutos: 1 });
});

test("a partir de uma hora, separa as horas", () => {
  assert.deepEqual(daqui(60 * 60), { horas: 1, minutos: 0 });
  assert.deepEqual(daqui(95 * 60), { horas: 1, minutos: 35 });
});

test("previsão vencida ou ausente não vira contagem", () => {
  assert.equal(daqui(0), null);
  assert.equal(daqui(-300), null);
  assert.equal(quantoFalta(null, agora), null);
});
