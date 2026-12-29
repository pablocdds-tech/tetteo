import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PONTOS_BASE_TOTAIS,
  ratearCentavos,
  regraDeRateio,
  validarMutexCentroEregra,
} from "./rateio";

/**
 * Cada caso abaixo é uma forma de o rateio mentir — e o rateio errado é dos
 * mais caros: ele reparte um centavo todo mês em todo lançamento, e o erro
 * só aparece quando o contador tenta fechar o DRE um ano depois.
 */

test("soma precisa fechar em 10 000 (100% exato) ou a regra é recusada", () => {
  const resultado = regraDeRateio.safeParse({
    nome: "Energia 70/30 errada",
    linhas: [
      { centroCustoId: "cozinha", pontosBase: 7000 },
      { centroCustoId: "salao", pontosBase: 2999 },
    ],
  });
  assert.equal(resultado.success, false);
  assert.match(
    resultado.success ? "" : resultado.error.issues[0].message,
    /100% exato/,
  );
});

test("regra recusa o mesmo centro aparecendo duas vezes", () => {
  const resultado = regraDeRateio.safeParse({
    nome: "Regra duplicada",
    linhas: [
      { centroCustoId: "cozinha", pontosBase: 5000 },
      { centroCustoId: "cozinha", pontosBase: 5000 },
    ],
  });
  assert.equal(resultado.success, false);
  assert.match(
    resultado.success ? "" : resultado.error.issues[0].message,
    /duas vezes/,
  );
});

test("regra exige pelo menos dois centros — rateio de um só não é rateio", () => {
  const resultado = regraDeRateio.safeParse({
    nome: "Só um",
    linhas: [{ centroCustoId: "cozinha", pontosBase: 10_000 }],
  });
  assert.equal(resultado.success, false);
});

test("regra aceita 70/30 e 33,33/33,33/33,34", () => {
  const dois = regraDeRateio.safeParse({
    nome: "Energia 70/30",
    linhas: [
      { centroCustoId: "cozinha", pontosBase: 7000 },
      { centroCustoId: "salao", pontosBase: 3000 },
    ],
  });
  assert.equal(dois.success, true);

  const tres = regraDeRateio.safeParse({
    nome: "Aluguel por área",
    linhas: [
      { centroCustoId: "cozinha", pontosBase: 3333 },
      { centroCustoId: "salao", pontosBase: 3333 },
      { centroCustoId: "delivery", pontosBase: 3334 },
    ],
  });
  assert.equal(tres.success, true);
});

test("ratearCentavos conserva centavos no caso clássico: R$ 10 em 3 (sobra 1 centavo)", () => {
  // Valor que não divide bem: floor(1000*3333/10000)=333 em cada, soma 999,
  // sobra 1 centavo que a primeira linha recebe.
  const fatias = ratearCentavos(1000, [
    { centroCustoId: "cozinha", pontosBase: 3333 },
    { centroCustoId: "salao", pontosBase: 3333 },
    { centroCustoId: "delivery", pontosBase: 3334 },
  ]);

  const soma = fatias.reduce((s, f) => s + f.centavos, 0);
  assert.equal(soma, 1000, "a soma das fatias precisa dar o valor original");
  // Dinheiro.ts é claro: os primeiros recebem a sobra.
  assert.deepEqual(
    fatias.map((f) => f.centavos),
    [334, 333, 333],
  );
});

test("ratearCentavos respeita a regra quando ela já fecha exato", () => {
  // Aqui a distribuição é ditada só pela regra: floor(10000*X/10000) = X.
  const fatias = ratearCentavos(100_00, [
    { centroCustoId: "cozinha", pontosBase: 3333 },
    { centroCustoId: "salao", pontosBase: 3333 },
    { centroCustoId: "delivery", pontosBase: 3334 },
  ]);

  assert.deepEqual(
    fatias.map((f) => f.centavos),
    [3333, 3333, 3334],
  );
});

test("ratearCentavos devolve resultado idêntico em rodadas repetidas", () => {
  const linhas = [
    { centroCustoId: "a", pontosBase: 3334 },
    { centroCustoId: "b", pontosBase: 3333 },
    { centroCustoId: "c", pontosBase: 3333 },
  ];
  const r1 = ratearCentavos(123_45, linhas);
  const r2 = ratearCentavos(123_45, linhas);
  assert.deepEqual(r1, r2);
});

test("ratearCentavos preserva o sinal em valor negativo (estorno)", () => {
  const fatias = ratearCentavos(-100_00, [
    { centroCustoId: "cozinha", pontosBase: 7000 },
    { centroCustoId: "salao", pontosBase: 3000 },
  ]);
  assert.equal(
    fatias.reduce((s, f) => s + f.centavos, 0),
    -100_00,
  );
  assert.deepEqual(
    fatias.map((f) => f.centavos),
    [-70_00, -30_00],
  );
});

test("ratearCentavos recusa linhas que não fecham em 100%", () => {
  assert.throws(
    () =>
      ratearCentavos(100_00, [
        { centroCustoId: "a", pontosBase: 5000 },
        { centroCustoId: "b", pontosBase: 4000 },
      ]),
    /não fecha em 100%/,
  );
});

test("ratearCentavos aceita valor zero — cada linha recebe zero", () => {
  const fatias = ratearCentavos(0, [
    { centroCustoId: "a", pontosBase: 5000 },
    { centroCustoId: "b", pontosBase: 5000 },
  ]);
  assert.deepEqual(
    fatias.map((f) => f.centavos),
    [0, 0],
  );
});

test("ratearCentavos aceita valor de 1 centavo dividido em 3 — primeiro leva, outros zeram", () => {
  const fatias = ratearCentavos(1, [
    { centroCustoId: "a", pontosBase: 3334 },
    { centroCustoId: "b", pontosBase: 3333 },
    { centroCustoId: "c", pontosBase: 3333 },
  ]);
  assert.deepEqual(
    fatias.map((f) => f.centavos),
    [1, 0, 0],
  );
  assert.equal(
    fatias.reduce((s, f) => s + f.centavos, 0),
    1,
  );
});

test("mutex: centro único e regra de rateio no mesmo lançamento é recusado", () => {
  assert.throws(
    () =>
      validarMutexCentroEregra({
        centroCustoId: "cozinha",
        regraRateioId: "energia-70-30",
      }),
    /não os dois/,
  );
});

test("mutex aceita centro único sem regra, regra sem centro, ou nenhum", () => {
  assert.doesNotThrow(() =>
    validarMutexCentroEregra({ centroCustoId: "cozinha", regraRateioId: null }),
  );
  assert.doesNotThrow(() =>
    validarMutexCentroEregra({
      centroCustoId: null,
      regraRateioId: "energia-70-30",
    }),
  );
  assert.doesNotThrow(() =>
    validarMutexCentroEregra({ centroCustoId: null, regraRateioId: null }),
  );
});

test("PONTOS_BASE_TOTAIS é 10 000 — contrato do módulo", () => {
  assert.equal(PONTOS_BASE_TOTAIS, 10_000);
});
