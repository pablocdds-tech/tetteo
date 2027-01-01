import { strict as assert } from "node:assert";
import { test } from "node:test";

import { diaNoFuso, inicioNoFuso } from "./bancos";
import {
  diaDoVencimento,
  diasDoRecorte,
  diasEntre,
  filtroDeVencimento,
  montarVisaoGeral,
  situacaoDoVencimento,
  somarDias,
  type FiltroDeVencimento,
  type TituloAberto,
} from "./visao-geral";

const FORTALEZA = "America/Fortaleza";
const HOJE = "2027-01-05";

/** Aplica o filtro de banco a um instante, como o Postgres faria. */
function passa(f: FiltroDeVencimento, v: Date) {
  const t = v.getTime();
  const naFaixa =
    (!f.gte || t >= f.gte.getTime()) &&
    (!f.lt || t < f.lt.getTime()) &&
    !f.excluir.some((e) => e.getTime() === t);
  return naFaixa || f.incluir.some((i) => i.getTime() === t);
}

test("data gravada pelo formulário (meia-noite UTC) vale como está escrita", () => {
  const v = new Date("2027-01-05T00:00:00.000Z");
  // Lida no fuso da loja seria a véspera, 21h — o erro de um dia.
  assert.equal(diaNoFuso(v, FORTALEZA), "2027-01-04");
  assert.equal(diaDoVencimento(v, FORTALEZA), "2027-01-05");
});

test("vencimento às 00:00 de hoje no fuso da loja é hoje, não ontem nem amanhã", () => {
  const v = inicioNoFuso(HOJE, FORTALEZA);
  assert.equal(v.toISOString(), "2027-01-05T03:00:00.000Z");
  assert.equal(diaDoVencimento(v, FORTALEZA), HOJE);
  const visao = montarVisaoGeral({
    hoje: HOJE,
    saldoCentavos: 0,
    titulos: [
      { direcao: "PAGAR", dia: diaDoVencimento(v, FORTALEZA), centavos: 100 },
    ],
  });
  assert.equal(visao.pagar.hoje.centavos, 100);
  assert.equal(visao.pagar.vencido.centavos, 0);
  assert.equal(visao.pagar.seteDias.centavos, 0);
});

test("vencimento às 23:59 de hoje na loja (já amanhã em UTC) continua sendo hoje", () => {
  const v = new Date("2027-01-06T02:59:00.000Z");
  assert.equal(diaDoVencimento(v, FORTALEZA), HOJE);
});

test("fuso à frente de UTC: meia-noite local cai na véspera em UTC", () => {
  const v = inicioNoFuso(HOJE, "Asia/Tokyo");
  assert.equal(v.toISOString(), "2027-01-04T15:00:00.000Z");
  assert.equal(diaDoVencimento(v, "Asia/Tokyo"), HOJE);
});

test("somar dias atravessa mês, ano e fevereiro bissexto", () => {
  assert.equal(somarDias("2026-12-31", 1), "2027-01-01");
  assert.equal(somarDias("2027-01-01", -1), "2026-12-31");
  assert.equal(somarDias("2028-02-28", 1), "2028-02-29");
  assert.equal(diasEntre("2026-12-29", "2027-01-05"), 7);
  assert.equal(diasEntre("2027-01-05", "2026-12-29"), -7);
});

test("recortes: 7 e 30 dias começam amanhã", () => {
  assert.deepEqual(diasDoRecorte("vencidos", HOJE), {
    de: null,
    ate: "2027-01-04",
  });
  assert.deepEqual(diasDoRecorte("hoje", HOJE), { de: HOJE, ate: HOJE });
  assert.deepEqual(diasDoRecorte("7dias", HOJE), {
    de: "2027-01-06",
    ate: "2027-01-12",
  });
  assert.deepEqual(diasDoRecorte("30dias", HOJE), {
    de: "2027-01-06",
    ate: "2027-02-04",
  });
});

test("o filtro de banco decide o mesmo dia que diaDoVencimento, nos dois formatos", () => {
  const instantes = [
    "2027-01-03T00:00:00.000Z",
    "2027-01-04T00:00:00.000Z",
    "2027-01-04T03:00:00.000Z",
    "2027-01-05T00:00:00.000Z",
    "2027-01-05T02:59:59.000Z",
    "2027-01-05T03:00:00.000Z",
    "2027-01-05T15:00:00.000Z",
    "2027-01-06T00:00:00.000Z",
    "2027-01-06T02:59:00.000Z",
    "2027-01-06T03:00:00.000Z",
    "2027-01-07T00:00:00.000Z",
    "2027-01-12T00:00:00.000Z",
    "2027-01-13T00:00:00.000Z",
    "2027-01-13T02:00:00.000Z",
    "2027-01-13T03:00:00.000Z",
  ].map((i) => new Date(i));
  for (const fuso of [FORTALEZA, "UTC", "Asia/Tokyo", "America/Sao_Paulo"])
    for (const recorte of ["vencidos", "hoje", "7dias", "30dias"] as const) {
      const { de, ate } = diasDoRecorte(recorte, HOJE);
      const filtro = filtroDeVencimento(de, ate, fuso);
      for (const v of instantes) {
        const dia = diaDoVencimento(v, fuso);
        const esperado = (!de || dia >= de) && dia <= ate;
        assert.equal(
          passa(filtro, v),
          esperado,
          `${recorte} ${fuso} ${v.toISOString()} (dia ${dia})`,
        );
      }
    }
});

const titulo = (
  direcao: "PAGAR" | "RECEBER",
  dia: string,
  reais: number,
): TituloAberto => ({ direcao, dia, centavos: Math.round(reais * 100) });

test("faixas: vencido, hoje, 7 dias e 30 dias sem contar o mesmo título duas vezes", () => {
  const v = montarVisaoGeral({
    hoje: HOJE,
    saldoCentavos: null,
    titulos: [
      titulo("PAGAR", "2027-01-04", 100),
      titulo("PAGAR", "2026-12-20", 50),
      titulo("PAGAR", HOJE, 200),
      titulo("PAGAR", "2027-01-06", 300),
      titulo("PAGAR", "2027-01-12", 400),
      titulo("PAGAR", "2027-01-13", 500),
      titulo("PAGAR", "2027-02-04", 600),
      titulo("PAGAR", "2027-02-05", 700),
      titulo("RECEBER", "2027-01-03", 80),
      titulo("RECEBER", "2027-01-10", 900),
    ],
  });
  assert.deepEqual(v.pagar.vencido, { centavos: 15000, quantidade: 2 });
  assert.deepEqual(v.pagar.hoje, { centavos: 20000, quantidade: 1 });
  assert.deepEqual(v.pagar.seteDias, { centavos: 70000, quantidade: 2 });
  assert.deepEqual(v.pagar.trintaDias, { centavos: 180000, quantidade: 4 });
  assert.deepEqual(v.pagar.emAberto, { centavos: 285000, quantidade: 8 });
  assert.deepEqual(v.receber.vencido, { centavos: 8000, quantidade: 1 });
  assert.deepEqual(v.receber.seteDias, { centavos: 90000, quantidade: 1 });
  // Sem saldo conhecido a projeção não inventa zero.
  assert.equal(v.projecao.dias[0].saldo, null);
  assert.equal(v.projecao.primeiroNegativo, null);
  assert.equal(v.projecao.menorSaldo, null);
});

test("projeção: saldo + recebimentos − pagamentos, com o primeiro dia negativo e o menor saldo", () => {
  const v = montarVisaoGeral({
    hoje: HOJE,
    saldoCentavos: 100000,
    titulos: [
      titulo("PAGAR", "2027-01-02", 300), // vencido: sai hoje
      titulo("RECEBER", "2027-01-02", 5000), // atrasado: não entra
      titulo("PAGAR", "2027-01-07", 900),
      titulo("RECEBER", "2027-01-09", 400),
      titulo("PAGAR", "2027-01-20", 600),
      titulo("RECEBER", "2027-01-25", 2000),
      titulo("PAGAR", "2027-03-01", 99999), // fora do horizonte
    ],
  });
  assert.equal(v.projecao.dias.length, 31);
  assert.equal(v.projecao.dias[0].dia, HOJE);
  assert.equal(v.projecao.dias[0].saldo, 70000);
  assert.equal(v.projecao.dias[2].saldo, -20000);
  assert.deepEqual(v.projecao.primeiroNegativo, {
    dia: "2027-01-07",
    saldo: -20000,
  });
  assert.deepEqual(v.projecao.menorSaldo, { dia: "2027-01-20", saldo: -40000 });
  assert.equal(v.projecao.dias[30].dia, "2027-02-04");
  assert.equal(v.projecao.dias[30].saldo, 160000);
  assert.equal(v.projecao.vencidoConsiderado, 30000);
  assert.equal(v.projecao.atrasadoIgnorado, 500000);
  // Semanas somam exatamente os dias, e a crítica é a do primeiro negativo.
  assert.equal(
    v.projecao.semanas.reduce((s, x) => s + x.saidas, 0),
    30000 + 90000 + 60000,
  );
  assert.deepEqual(
    v.projecao.semanas.map((s) => s.critica),
    [true, false, false, false, false],
  );
  assert.equal(v.projecao.semanas[0].menorSaldo, -20000);
});

test("saldo que nunca fica negativo não acusa dia crítico", () => {
  const v = montarVisaoGeral({
    hoje: HOJE,
    saldoCentavos: 50000,
    titulos: [titulo("PAGAR", "2027-01-10", 500)],
  });
  assert.equal(v.projecao.primeiroNegativo, null);
  assert.deepEqual(v.projecao.menorSaldo, { dia: "2027-01-10", saldo: 0 });
});

test("situação em texto: vencido há N dias, hoje, amanhã", () => {
  assert.deepEqual(situacaoDoVencimento("2027-01-02", HOJE), {
    tom: "ruim",
    texto: "Vencido há 3 dias",
    dias: -3,
  });
  assert.equal(
    situacaoDoVencimento("2027-01-04", HOJE).texto,
    "Vencido há 1 dia",
  );
  assert.equal(situacaoDoVencimento(HOJE, HOJE).texto, "Vence hoje");
  assert.equal(situacaoDoVencimento("2027-01-06", HOJE).texto, "Vence amanhã");
  assert.equal(
    situacaoDoVencimento("2027-01-15", HOJE).texto,
    "Vence em 10 dias",
  );
});
