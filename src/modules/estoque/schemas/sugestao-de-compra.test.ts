import assert from "node:assert/strict";
import { test } from "node:test";

import {
  consumoDoMovimento,
  diasMedidos,
  listaEmTexto,
  sugerirCompra,
  type DadosParaSugerir,
} from "./sugestao-de-compra";

const base: DadosParaSugerir = {
  unidade: "kg",
  consumidoMilesimos: 89_600, // 3,2 kg/dia em 28 dias
  diasMedidos: 28,
  janelaDias: 28,
  saldoMilesimos: 7_600,
  minimoMilesimos: null,
  prazoEntregaDias: 2,
  coberturaDias: 7,
  embalagem: { nome: "Caixa 25 kg", milesimos: 25_000 },
};

test("a conta do exemplo: 3,2 kg/dia × (2 + 7) − 7,6 kg = 21,2 kg → 1 caixa de 25 kg", () => {
  const s = sugerirCompra(base);
  assert.equal(s.situacao, "COMPRAR");
  assert.equal(s.base, "CONSUMO");
  assert.equal(s.consumoDiarioMilesimos, 3_200);
  assert.equal(s.faltaMilesimos, 21_200);
  assert.equal(s.embalagens, 1);
  assert.equal(s.compraMilesimos, 25_000);
  assert.equal(s.diasDeEstoque, 2);
  assert.equal(
    s.memoria,
    "consome 3,2 kg/dia × (2 dias de entrega + 7 de cobertura) − 7,6 kg em estoque = 21,2 kg → 1 × Caixa 25 kg = 25 kg",
  );
  assert.deepEqual(s.avisos, []);
});

test("arredonda sempre para cima, em embalagens inteiras", () => {
  // Falta 25,001 kg: uma caixa não basta.
  const s = sugerirCompra({ ...base, saldoMilesimos: 3_799 });
  assert.equal(s.faltaMilesimos, 25_001);
  assert.equal(s.embalagens, 2);
  assert.equal(s.compraMilesimos, 50_000);

  // Falta exatamente uma caixa: uma caixa.
  const exato = sugerirCompra({ ...base, saldoMilesimos: 3_800 });
  assert.equal(exato.embalagens, 1);
  assert.equal(exato.compraMilesimos, 25_000);
});

test("sem embalagem de compra a quantidade fica exata, e a memória diz", () => {
  const s = sugerirCompra({ ...base, embalagem: null });
  assert.equal(s.embalagens, null);
  assert.equal(s.compraMilesimos, 21_200);
  assert.match(s.memoria, /sem embalagem de compra cadastrada/);
});

test("a média é arredondada uma vez e a conta usa o número mostrado", () => {
  // 100 kg em 28 dias = 3,571428… → 3,571 kg/dia.
  const s = sugerirCompra({
    ...base,
    consumidoMilesimos: 100_000,
    saldoMilesimos: 0,
    embalagem: null,
  });
  assert.equal(s.consumoDiarioMilesimos, 3_571);
  // 3,571 × 9 = 32,139 — e não 100 × 9 / 28 = 32,143.
  assert.equal(s.faltaMilesimos, 32_139);
  assert.match(s.memoria, /consome 3,571 kg\/dia/);
  assert.match(s.memoria, /= 32,139 kg/);
});

test("sem consumo medido NÃO sugere zero: diz sem histórico", () => {
  const s = sugerirCompra({ ...base, consumidoMilesimos: null });
  assert.equal(s.situacao, "SEM_HISTORICO");
  assert.equal(s.compraMilesimos, null);
  assert.equal(s.faltaMilesimos, null);
  assert.equal(s.consumoDiarioMilesimos, null);
  assert.match(s.memoria, /Sem histórico de consumo nos últimos 28 dias/);
  assert.match(s.memoria, /não sugere quantidade/);
});

test("sem histórico mas abaixo do mínimo: completa o mínimo e diz que foi por ele", () => {
  const s = sugerirCompra({
    ...base,
    consumidoMilesimos: null,
    minimoMilesimos: 15_000,
    saldoMilesimos: 3_500,
  });
  assert.equal(s.situacao, "COMPRAR");
  assert.equal(s.base, "MINIMO");
  assert.equal(s.faltaMilesimos, 11_500);
  assert.equal(s.compraMilesimos, 25_000);
  assert.match(
    s.memoria,
    /Pelo mínimo cadastrado: 15 kg − 3,5 kg em estoque = 11,5 kg/,
  );
});

test("consumo líquido zero ou negativo (sobras de contagem) também é sem histórico", () => {
  for (const consumido of [0, -4_000]) {
    const s = sugerirCompra({ ...base, consumidoMilesimos: consumido });
    assert.equal(s.situacao, "SEM_HISTORICO");
    assert.equal(s.compraMilesimos, null);
  }
});

test("nunca contado nesta loja: sem saldo não há conta", () => {
  const s = sugerirCompra({ ...base, saldoMilesimos: null });
  assert.equal(s.situacao, "SEM_SALDO");
  assert.equal(s.compraMilesimos, null);
});

test("estoque que cobre o período não gera compra", () => {
  const s = sugerirCompra({ ...base, saldoMilesimos: 40_000 });
  assert.equal(s.situacao, "SUFICIENTE");
  assert.equal(s.compraMilesimos, null);
  assert.equal(s.diasDeEstoque, 12);
  assert.match(s.memoria, /há 40 kg em estoque — não falta/);
});

test("o mínimo cadastrado é piso: se pede mais que o consumo previsto, vale ele", () => {
  const s = sugerirCompra({ ...base, minimoMilesimos: 40_000 });
  assert.equal(s.base, "MINIMO");
  assert.equal(s.faltaMilesimos, 32_400);
  assert.equal(s.embalagens, 2);
  assert.match(s.memoria, /^mínimo de 40 kg \(maior que o consumo previsto/);

  // Mínimo menor que o previsto não muda nada.
  const menor = sugerirCompra({ ...base, minimoMilesimos: 10_000 });
  assert.equal(menor.base, "CONSUMO");
  assert.equal(menor.faltaMilesimos, 21_200);
});

test("saldo negativo entra como zero, com aviso", () => {
  const s = sugerirCompra({ ...base, saldoMilesimos: -2_000 });
  assert.equal(s.faltaMilesimos, 28_800);
  assert.equal(s.avisos.length, 1);
  assert.match(s.avisos[0], /negativo/);
});

test("poucos dias de história: calcula, mas avisa", () => {
  const s = sugerirCompra({
    ...base,
    consumidoMilesimos: 9_600,
    diasMedidos: 3,
  });
  assert.equal(s.consumoDiarioMilesimos, 3_200);
  assert.match(s.avisos[0], /só 3 dias/);
});

test("o que conta como consumo, e com que sinal", () => {
  const m = (tipo: string, motivo: string | null = null, milesimos = 1_000) =>
    consumoDoMovimento({ tipo: tipo as never, milesimos, motivo });

  for (const tipo of [
    "VENDA",
    "PERDA",
    "QUEBRA",
    "CONSUMO_INTERNO",
    "DOACAO",
    "PRODUCAO_CONSUMO",
  ]) {
    assert.equal(m(tipo), 1_000, tipo);
  }
  assert.equal(m("ESTORNO_VENDA"), -1_000);
  // Estorno de perda é uma perda negativa.
  assert.equal(m("PERDA", null, -500), -500);
  // Diferença de contagem: faltou é consumo, sobrou abate.
  assert.equal(m("AJUSTE", "Faltou 1 em relação ao sistema"), 1_000);
  assert.equal(m("AJUSTE", "Sobrou 1 em relação ao sistema"), -1_000);
  // Não é consumo.
  for (const tipo of [
    "ENTRADA",
    "DEVOLUCAO",
    "TRANSFERENCIA",
    "PRODUCAO_ENTRADA",
  ]) {
    assert.equal(m(tipo), 0, tipo);
  }
});

test("dias medidos: a janela, ou o tempo de história se for menor", () => {
  const agora = new Date("2027-01-29T12:00:00Z");
  assert.equal(diasMedidos(28, null, agora), 28);
  assert.equal(diasMedidos(28, new Date("2026-06-01T00:00:00Z"), agora), 28);
  assert.equal(diasMedidos(28, new Date("2027-01-26T12:00:00Z"), agora), 3);
  // Movimento de hoje: um dia, nunca zero.
  assert.equal(diasMedidos(28, new Date("2027-01-29T11:00:00Z"), agora), 1);
});

test("a lista em texto para copiar", () => {
  assert.equal(
    listaEmTexto("Lista de compras — Loja A", [
      {
        nome: "Mussarela",
        quantidade: "25",
        unidade: "kg",
        nota: "1 × Caixa 25 kg",
      },
      { nome: "Tomate", quantidade: "8", unidade: "kg" },
    ]),
    "Lista de compras — Loja A\n- Mussarela: 25 kg (1 × Caixa 25 kg)\n- Tomate: 8 kg",
  );
});
