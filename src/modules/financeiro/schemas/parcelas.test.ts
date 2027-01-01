import { strict as assert } from "node:assert";
import { test } from "node:test";

import { planejarParcelas, resumirGrupo } from "./parcelas";

test("R$ 3.400 em 2× são duas de R$ 1.700", () => {
  assert.deepEqual(planejarParcelas(340000, 2, "2027-01-10"), [
    { numero: 1, centavos: 170000, vencimento: "2027-01-10" },
    { numero: 2, centavos: 170000, vencimento: "2027-02-10" },
  ]);
});

test("R$ 100 em 3× dá 33,34 + 33,33 + 33,33 e soma exatamente 100", () => {
  const p = planejarParcelas(10000, 3, "2027-01-15");
  assert.deepEqual(
    p.map((x) => x.centavos),
    [3334, 3333, 3333],
  );
  assert.equal(
    p.reduce((s, x) => s + x.centavos, 0),
    10000,
  );
});

test("uma vez só devolve a própria conta", () => {
  assert.deepEqual(planejarParcelas(120000, 1, "2027-03-05"), [
    { numero: 1, centavos: 120000, vencimento: "2027-03-05" },
  ]);
});

test("dia 31 cai no último dia dos meses curtos sem deslocar as seguintes", () => {
  assert.deepEqual(
    planejarParcelas(40000, 4, "2027-01-31").map((p) => p.vencimento),
    ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"],
  );
});

test("vira o ano", () => {
  assert.deepEqual(
    planejarParcelas(30000, 3, "2026-12-10").map((p) => p.vencimento),
    ["2026-12-10", "2027-01-10", "2027-02-10"],
  );
});

test("soma exata para qualquer divisão até 60 vezes", () => {
  for (const total of [1, 99, 100, 101, 999999, 123456789])
    for (let vezes = 1; vezes <= 60; vezes++) {
      if (total < vezes) continue;
      const p = planejarParcelas(total, vezes, "2027-01-01");
      assert.equal(
        p.reduce((s, x) => s + x.centavos, 0),
        total,
      );
      assert.ok(
        Math.max(...p.map((x) => x.centavos)) -
          Math.min(...p.map((x) => x.centavos)) <=
          1,
      );
    }
});

test("recusa zero, negativo, mais de 60 vezes e menos de um centavo por parcela", () => {
  assert.throws(() => planejarParcelas(0, 2, "2027-01-01"));
  assert.throws(() => planejarParcelas(-100, 2, "2027-01-01"));
  assert.throws(() => planejarParcelas(100, 61, "2027-01-01"));
  assert.throws(() => planejarParcelas(2, 3, "2027-01-01"));
  assert.throws(() => planejarParcelas(100, 2, "2027-02-30"));
});

test("grupo: nota de R$ 1.200 em 2× com baixa de R$ 250 na primeira deixa R$ 950", () => {
  const r = resumirGrupo([
    {
      id: "a",
      parcela: 1,
      status: "ABERTO",
      dia: "2027-01-10",
      liquidoCentavos: 60000,
      pagoCentavos: 25000,
    },
    {
      id: "b",
      parcela: 2,
      status: "ABERTO",
      dia: "2027-02-10",
      liquidoCentavos: 60000,
      pagoCentavos: 0,
    },
  ]);
  assert.equal(r.totalCentavos, 120000);
  assert.equal(r.pagoCentavos, 25000);
  assert.equal(r.abertoCentavos, 95000);
  assert.deepEqual(r.proxima, {
    id: "a",
    parcela: 1,
    dia: "2027-01-10",
    centavos: 35000,
  });
});

test("grupo: parcela cancelada sai do total; quitada não é a próxima", () => {
  const r = resumirGrupo([
    {
      id: "a",
      parcela: 1,
      status: "QUITADO",
      dia: "2027-01-10",
      liquidoCentavos: 1000,
      pagoCentavos: 1000,
    },
    {
      id: "b",
      parcela: 2,
      status: "CANCELADO",
      dia: "2027-02-10",
      liquidoCentavos: 1000,
      pagoCentavos: 0,
    },
    {
      id: "c",
      parcela: 3,
      status: "ABERTO",
      dia: "2027-03-10",
      liquidoCentavos: 1000,
      pagoCentavos: 0,
    },
  ]);
  assert.equal(r.totalCentavos, 2000);
  assert.equal(r.abertoCentavos, 1000);
  assert.equal(r.quitadas, 1);
  assert.equal(r.canceladas, 1);
  assert.equal(r.proxima?.id, "c");
});
