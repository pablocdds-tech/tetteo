import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  andamentoDaCompra,
  calendarioDeCompromissos,
  planejarParcelasRestantes,
  cicloDaReferencia,
  faturaDaCompra,
  planejarCompraNoCartao,
  situacaoDaFatura,
  totalDaFatura,
} from "./cartoes";

test("fecha 25, vence 5: compra até o dia 25 entra na fatura que vence no mês seguinte", () => {
  assert.deepEqual(faturaDaCompra("2027-03-10", 25, 5), {
    referencia: "2027-04",
    fechamento: "2027-03-25",
    vencimento: "2027-04-05",
  });
  // O dia do fechamento ainda é da fatura que fecha.
  assert.equal(faturaDaCompra("2027-03-25", 25, 5).referencia, "2027-04");
  // No dia seguinte já é a próxima.
  assert.deepEqual(faturaDaCompra("2027-03-26", 25, 5), {
    referencia: "2027-05",
    fechamento: "2027-04-25",
    vencimento: "2027-05-05",
  });
});

test("fecha 3, vence 10: a fatura vence no mesmo mês em que fecha", () => {
  assert.deepEqual(faturaDaCompra("2027-03-02", 3, 10), {
    referencia: "2027-03",
    fechamento: "2027-03-03",
    vencimento: "2027-03-10",
  });
  assert.equal(faturaDaCompra("2027-03-04", 3, 10).referencia, "2027-04");
});

test("virada de ano: compra de dezembro depois do fechamento cai em fevereiro", () => {
  assert.deepEqual(faturaDaCompra("2026-12-28", 25, 5), {
    referencia: "2027-02",
    fechamento: "2027-01-25",
    vencimento: "2027-02-05",
  });
  assert.deepEqual(faturaDaCompra("2026-12-20", 25, 5), {
    referencia: "2027-01",
    fechamento: "2026-12-25",
    vencimento: "2027-01-05",
  });
});

test("fechamento no dia 31: mês curto fecha no último dia, sem empurrar os seguintes", () => {
  // Fevereiro de 2027 tem 28 dias.
  assert.deepEqual(faturaDaCompra("2027-02-28", 31, 10), {
    referencia: "2027-03",
    fechamento: "2027-02-28",
    vencimento: "2027-03-10",
  });
  assert.equal(faturaDaCompra("2027-03-01", 31, 10).fechamento, "2027-03-31");
  assert.equal(faturaDaCompra("2027-04-30", 31, 10).fechamento, "2027-04-30");
  // Bissexto: 29 de fevereiro de 2028.
  assert.equal(faturaDaCompra("2028-02-29", 31, 10).fechamento, "2028-02-29");
  assert.equal(faturaDaCompra("2028-02-29", 31, 10).referencia, "2028-03");
});

test("vencimento no dia 31 em mês curto vira o último dia do mês", () => {
  assert.deepEqual(faturaDaCompra("2027-02-10", 20, 31), {
    referencia: "2027-02",
    fechamento: "2027-02-20",
    vencimento: "2027-02-28",
  });
});

test("duas faturas seguidas nunca recebem a mesma referência (30/31 em fevereiro)", () => {
  const referencias = new Set<string>();
  for (let mes = 1; mes <= 12; mes++) {
    const dia = `2027-${String(mes).padStart(2, "0")}-01`;
    referencias.add(faturaDaCompra(dia, 30, 31).referencia);
  }
  assert.equal(referencias.size, 12);
});

test("cicloDaReferencia é o inverso de faturaDaCompra", () => {
  for (const [f, v] of [
    [25, 5],
    [3, 10],
    [31, 10],
    [10, 10],
  ]) {
    const ciclo = faturaDaCompra("2027-07-15", f, v);
    assert.deepEqual(cicloDaReferencia(ciclo.referencia, f, v), ciclo);
  }
});

test("compra em 3× cai em três faturas seguidas e a soma fecha", () => {
  const p = planejarCompraNoCartao({
    totalCentavos: 10_000,
    vezes: 3,
    dia: "2027-01-30",
    diaFechamento: 25,
    diaVencimento: 5,
  });
  assert.deepEqual(
    p.map((x) => [x.numero, x.centavos, x.referencia, x.vencimento]),
    [
      [1, 3334, "2027-03", "2027-03-05"],
      [2, 3333, "2027-04", "2027-04-05"],
      [3, 3333, "2027-05", "2027-05-05"],
    ],
  );
  assert.equal(
    p.reduce((s, x) => s + x.centavos, 0),
    10_000,
  );
});

test("parcelas com fechamento no dia 31 atravessam fevereiro e a virada do ano", () => {
  const p = planejarCompraNoCartao({
    totalCentavos: 120_000,
    vezes: 4,
    dia: "2026-12-31",
    diaFechamento: 31,
    diaVencimento: 10,
  });
  assert.deepEqual(
    p.map((x) => [x.fechamento, x.vencimento, x.referencia]),
    [
      ["2026-12-31", "2027-01-10", "2027-01"],
      ["2027-01-31", "2027-02-10", "2027-02"],
      ["2027-02-28", "2027-03-10", "2027-03"],
      ["2027-03-31", "2027-04-10", "2027-04"],
    ],
  );
});

test("exemplo do planejamento: 10× de R$ 300, a 4ª parcela está na fatura de março", () => {
  // Compra em novembro de 2026, fecha 25, vence 5: 1ª parcela em dez/2026.
  const p = planejarCompraNoCartao({
    totalCentavos: 300_000,
    vezes: 10,
    dia: "2026-11-10",
    diaFechamento: 25,
    diaVencimento: 5,
  });
  assert.equal(p[3].referencia, "2027-03");
  assert.equal(p[3].centavos, 30_000);
  const depoisDeMarco = p.filter((x) => x.referencia > "2027-03");
  assert.equal(depoisDeMarco.length, 6);
  assert.equal(
    depoisDeMarco.reduce((s, x) => s + x.centavos, 0),
    180_000,
  );
  assert.equal(p.at(-1)!.referencia, "2027-09");
});

test("a primeira fatura pode ser ajustada um mês, não mais", () => {
  const base = {
    totalCentavos: 5_000,
    vezes: 2,
    dia: "2027-03-25",
    diaFechamento: 25,
    diaVencimento: 5,
  };
  assert.deepEqual(
    planejarCompraNoCartao({ ...base, primeiraReferencia: "2027-05" }).map(
      (x) => x.referencia,
    ),
    ["2027-05", "2027-06"],
  );
  assert.deepEqual(
    planejarCompraNoCartao({ ...base, primeiraReferencia: "2027-04" }).map(
      (x) => x.referencia,
    ),
    ["2027-04", "2027-05"],
  );
  assert.throws(
    () => planejarCompraNoCartao({ ...base, primeiraReferencia: "2027-08" }),
    /primeira fatura/,
  );
});

test("dias fora de 1 a 31 são recusados", () => {
  assert.throws(() => faturaDaCompra("2027-01-01", 0, 5), /1 a 31/);
  assert.throws(() => faturaDaCompra("2027-01-01", 10, 32), /1 a 31/);
});

test("total da fatura soma só as parcelas não canceladas", () => {
  assert.equal(
    totalDaFatura([
      { centavos: 3334, cancelada: false },
      { centavos: 12_990, cancelada: false },
      { centavos: 5_000, cancelada: true },
    ]),
    16_324,
  );
  assert.equal(totalDaFatura([]), 0);
});

test("situação da fatura: aberta até o fechamento, fechada depois, paga quando coberta", () => {
  const f = { fechamento: "2027-03-25", totalCentavos: 200_000 };
  assert.equal(
    situacaoDaFatura({ ...f, hoje: "2027-03-25", pagoCentavos: 0 }),
    "ABERTA",
  );
  assert.equal(
    situacaoDaFatura({ ...f, hoje: "2027-03-26", pagoCentavos: 0 }),
    "FECHADA",
  );
  // R$ 2.000 pagos em 700 + 1.300: depois do primeiro ainda não está paga.
  assert.equal(
    situacaoDaFatura({ ...f, hoje: "2027-04-02", pagoCentavos: 70_000 }),
    "FECHADA",
  );
  assert.equal(
    situacaoDaFatura({ ...f, hoje: "2027-04-02", pagoCentavos: 200_000 }),
    "PAGA",
  );
  // Sem valor nenhum nunca é "paga".
  assert.equal(
    situacaoDaFatura({
      hoje: "2027-04-02",
      fechamento: "2027-03-25",
      totalCentavos: 0,
      pagoCentavos: 0,
    }),
    "FECHADA",
  );
});

test("compra já em andamento: o exemplo do Notion (4 de 10, março de 2027)", () => {
  const plano = planejarParcelasRestantes({
    parcelaCentavos: 30_000,
    parcelaAtual: 4,
    vezes: 10,
    referencia: "2027-03",
    diaFechamento: 25,
    diaVencimento: 5,
  });
  assert.equal(plano.length, 7);
  assert.deepEqual(
    [plano[0].numero, plano[0].referencia, plano.at(-1)!.referencia],
    [4, "2027-03", "2027-09"],
  );
  // Depois de pagar março: seis parcelas, R$ 1.800, até setembro.
  assert.deepEqual(
    andamentoDaCompra(
      plano.map((p) => ({ ...p, paga: p.referencia === "2027-03" })),
    ),
    { faltam: 6, centavos: 180_000, ultima: "2027-09" },
  );
  // Em outubro ela deixa de comprometer R$ 300.
  const meses = calendarioDeCompromissos(
    plano
      .filter((p) => p.referencia !== "2027-03")
      .map((p) => ({ referencia: p.referencia, saldoCentavos: p.centavos })),
    plano.map((p) => ({ ...p, compraId: "a", vezes: 10 })),
  );
  assert.equal(meses.length, 7);
  assert.deepEqual(meses.at(-1), {
    referencia: "2027-10",
    centavos: 0,
    liberaCentavos: 30_000,
  });
  assert.ok(meses.slice(0, -1).every((m) => m.liberaCentavos === 0));
});

test("compra já em andamento: a parcela atual não passa do total; vira o ano", () => {
  const base = {
    parcelaCentavos: 100,
    vezes: 3,
    referencia: "2027-12",
    diaFechamento: 31,
    diaVencimento: 10,
  };
  assert.throws(
    () => planejarParcelasRestantes({ ...base, parcelaAtual: 4 }),
    /parcela atual/,
  );
  assert.deepEqual(
    planejarParcelasRestantes({ ...base, parcelaAtual: 2 }).map(
      (p) => p.referencia,
    ),
    ["2027-12", "2028-01"],
  );
});
