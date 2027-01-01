import assert from "node:assert/strict";
import { test } from "node:test";

import {
  apurarCmv,
  apurarTeorico,
  consolidarIndicadores,
  indicadorDeCmv,
  REGRAS_PADRAO,
  SALDO_ZERO,
  tipoDoConjunto,
  type InsumoNoPeriodo,
  type Saldo,
} from "./apuracao";
import {
  custoUnitarioDe,
  emCentavos,
  emCustoExato,
  emMilesimos,
  multiplicarPorFator,
  paraEscala,
  percentualDe,
  pontosBase,
  pontosPercentuais,
  valorDaQuantidade,
} from "@/lib/exato";

/**
 * O CMV decide preço de cardápio. Cada caso abaixo é uma forma de o número
 * sair errado sem parecer errado.
 */

/** Um saldo a partir de quantidade e custo unitário — como a contagem grava. */
const saldo = (quantidade: number, custo: number): Saldo => ({
  milesimos: emMilesimos(quantidade),
  centavos: valorDaQuantidade(emMilesimos(quantidade), emCustoExato(custo)),
});

/** Um saldo direto em reais, para os testes que falam em dinheiro. */
const reais = (valor: number): Saldo => ({
  milesimos: 0,
  centavos: emCentavos(valor),
});

function insumo(
  id: string,
  dados: Partial<InsumoNoPeriodo> = {},
): InsumoNoPeriodo {
  return {
    insumoId: id,
    nome: id,
    categoria: null,
    unidade: "KG",
    inicial: null,
    final: null,
    compras: SALDO_ZERO,
    devolucoes: SALDO_ZERO,
    produzido: SALDO_ZERO,
    usadoEmProducao: SALDO_ZERO,
    perdas: 0,
    quebras: 0,
    consumoInterno: 0,
    doacoes: 0,
    temSaldoNoSistema: false,
    ...dados,
  };
}

// ---------------------------------------------------------------------------
// A aritmética
// ---------------------------------------------------------------------------

test("dinheiro vira inteiro sem perder nem inventar centavo", () => {
  assert.equal(emCentavos("34.00"), 3400);
  assert.equal(emCentavos(0.1 + 0.2), 30);
  // 1,005 em ponto flutuante é 1,00499999…: a leitura não pode cair para 1,00.
  assert.equal(emCentavos("1.005"), 101);
  assert.equal(emCentavos("-1.005"), -101);
  assert.equal(emMilesimos("12.3456"), 12346);
  assert.equal(paraEscala("0.00005", 4), 1n);
  assert.equal(paraEscala({ toString: () => "7.25" }, 2), 725n);
});

test("o Decimal do Prisma em notação científica é lido por extenso", () => {
  const pequeno = {
    toString: () => "1e-7",
    toFixed: (casas: number) => (0.0000001).toFixed(casas),
  };
  assert.equal(paraEscala(pequeno, 4), 0n);
});

test("texto que não é número é recusado, não vira zero", () => {
  assert.throws(() => paraEscala("abc", 2));
  assert.throws(() => paraEscala(Number.NaN, 2));
});

test("quantidade vezes custo arredonda uma vez, para longe do zero", () => {
  // 6 kg a R$ 34,00 = R$ 204,00 — o exemplo da mussarela.
  assert.equal(valorDaQuantidade(6000, 340_000), 20_400);
  // 0,333 kg a R$ 10,00 = R$ 3,33.
  assert.equal(valorDaQuantidade(333, 100_000), 333);
  // 0,005 kg a R$ 1,00 = meio centavo: sobe.
  assert.equal(valorDaQuantidade(5, 10_000), 1);
  assert.equal(valorDaQuantidade(-5, 10_000), -1);
});

test("a conversão por fator é exata", () => {
  // 3 bisnagas de 1,5 kg.
  assert.equal(multiplicarPorFator(3000, 15_000), 4500);
  // 67 porções de 80 g = 5,36 kg.
  assert.equal(multiplicarPorFator(67_000, 800), 5360);
});

test("custo por quilo preparado: R$ 400 em 5,8 kg", () => {
  // 400 ÷ 5,8 = 68,9655… — o exemplo da carne de sol.
  assert.equal(custoUnitarioDe(40_000, 5800), 689_655);
});

test("percentual sem base é ausência, não zero", () => {
  assert.equal(pontosBase(3000, 0), null);
  assert.equal(pontosBase(3000, 7500), 4000);
  assert.equal(percentualDe(4020), "40,2");
  assert.equal(pontosPercentuais(220), "+2,2");
  assert.equal(pontosPercentuais(-150), "−1,5");
});

// ---------------------------------------------------------------------------
// A fórmula
// ---------------------------------------------------------------------------

test("TESTE MATEMÁTICO: 15.000 + 27.000 − 12.000 sobre 75.000, meta de 38%", () => {
  const apuracao = apurarCmv([
    insumo("estoque", {
      inicial: reais(15_000),
      compras: reais(27_000),
      final: reais(12_000),
    }),
  ]);

  assert.equal(apuracao.tipo, "REAL");
  assert.equal(apuracao.estoqueInicial, 1_500_000);
  assert.equal(apuracao.comprasLiquidas, 2_700_000);
  assert.equal(apuracao.estoqueFinal, 1_200_000);
  assert.equal(apuracao.cmv, 3_000_000);

  const indicador = indicadorDeCmv(apuracao.cmv, emCentavos(75_000), 3800);

  assert.equal(indicador.percentualBps, 4000, "CMV de 40%");
  assert.equal(indicador.desvioBps, 200, "+2 pontos percentuais");
  assert.equal(indicador.impactoAcimaDaMeta, 150_000, "R$ 1.500 acima da meta");
  assert.equal(indicador.situacao, "ATENCAO");
});

test("o exemplo do painel: R$ 80.400 sobre R$ 200.000 com meta de 38%", () => {
  const i = indicadorDeCmv(emCentavos(80_400), emCentavos(200_000), 3800);
  assert.equal(i.percentualBps, 4020);
  assert.equal(i.desvioBps, 220);
  assert.equal(i.impactoAcimaDaMeta, emCentavos(4400));
  assert.equal(i.situacao, "ACIMA");
});

test("cada ponta usa o custo congelado na sua contagem", () => {
  // A mussarela subiu de R$ 30 para R$ 40. Dez quilos no começo, dez no fim,
  // nada comprado: o consumo em QUANTIDADE é zero, e a alta de preço aparece
  // como valor — não como consumo inventado.
  const a = apurarCmv([
    insumo("mussarela", { inicial: saldo(10, 30), final: saldo(10, 40) }),
  ]);
  assert.equal(a.linhas[0].consumoMilesimos, 0);
  assert.equal(a.cmv, -10_000);
  assert.equal(a.suspeitas.length, 1);
});

test("devolução desconta a compra", () => {
  const a = apurarCmv([
    insumo("queijo", {
      inicial: saldo(10, 30),
      compras: saldo(20, 30),
      devolucoes: saldo(5, 30),
      final: saldo(4, 30),
    }),
  ]);
  // 10 + (20 − 5) − 4 = 21 kg a R$ 30.
  assert.equal(a.linhas[0].consumoMilesimos, 21_000);
  assert.equal(a.compras, 60_000);
  assert.equal(a.devolucoes, 15_000);
  assert.equal(a.comprasLiquidas, 45_000);
  assert.equal(a.cmv, 63_000);
});

// ---------------------------------------------------------------------------
// Real, estimado, indisponível
// ---------------------------------------------------------------------------

test("CMV SEM INVENTÁRIO: com compras é estimado, nunca real", () => {
  const a = apurarCmv([
    insumo("mussarela", { compras: reais(3400) }),
    insumo("farinha", { compras: reais(600) }),
  ]);

  assert.equal(a.tipo, "ESTIMADO");
  assert.equal(a.consumoMedido, 0);
  assert.equal(a.consumoEstimado, 400_000);
  assert.equal(a.cmv, 400_000);
  assert.equal(a.coberturaBps, 0, "nada foi medido");
  assert.deepEqual(
    a.faltas.map((f) => f.codigo),
    ["SEM_INVENTARIO_INICIAL", "SEM_INVENTARIO_FINAL"],
  );
});

test("sem contagem e sem compra, o CMV é indisponível — não zero", () => {
  const a = apurarCmv([]);
  assert.equal(a.tipo, "INDISPONIVEL");
  assert.equal(a.cmv, null);
  assert.equal(a.faltas[0].codigo, "SEM_BASE");

  const i = indicadorDeCmv(a.cmv, emCentavos(50_000), 3800);
  assert.equal(i.percentualBps, null);
  assert.equal(i.situacao, "SEM_DADO");
});

test("CMV SEM RECEITA: o valor existe, o percentual não", () => {
  const a = apurarCmv([
    insumo("estoque", {
      inicial: reais(1000),
      compras: reais(500),
      final: reais(800),
    }),
  ]);
  assert.equal(a.cmv, 70_000);

  const semReceita = indicadorDeCmv(a.cmv, null, 3800);
  assert.equal(semReceita.percentualBps, null);
  assert.equal(semReceita.impactoAcimaDaMeta, null);
  assert.equal(semReceita.situacao, "SEM_DADO");

  // Receita zero também não é base: dividir por ela não dá 0%.
  assert.equal(indicadorDeCmv(a.cmv, 0, 3800).percentualBps, null);
});

test("inventário cíclico incompleto NÃO produz CMV real", () => {
  // A contagem da semana pegou só a mussarela. A calabresa foi comprada e
  // tem saldo, mas ninguém contou.
  const a = apurarCmv([
    insumo("mussarela", {
      inicial: saldo(48, 34),
      compras: saldo(100, 34),
      final: saldo(42, 34),
    }),
    insumo("calabresa", { compras: reais(900), temSaldoNoSistema: true }),
  ]);

  assert.equal(a.tipo, "ESTIMADO");
  // (48 + 100 − 42) × 34 = 3.604,00 medidos; 900,00 supostos.
  assert.equal(a.consumoMedido, 360_400);
  assert.equal(a.consumoEstimado, 90_000);
  assert.equal(a.cmv, 450_400);
  assert.equal(a.coberturaBps, 8002, "80% do número foi medido");
  assert.equal(a.faltas[0].codigo, "ITENS_SEM_CONTAGEM");
});

test("saldo no sistema sem contagem basta para não ser real", () => {
  const a = apurarCmv([
    insumo("mussarela", { inicial: saldo(10, 30), final: saldo(8, 30) }),
    insumo("azeite", { temSaldoNoSistema: true }),
  ]);
  assert.equal(a.tipo, "ESTIMADO");
  assert.equal(a.itens.semContagem, 1);
});

test("contado numa ponta só não vira consumo inventado", () => {
  const a = apurarCmv([
    insumo("novo", { final: saldo(5, 10), compras: saldo(8, 10) }),
  ]);
  assert.equal(a.linhas[0].situacao, "SEM_INICIAL");
  assert.equal(a.linhas[0].consumoMilesimos, null);
  assert.equal(a.tipo, "ESTIMADO");
});

test("insumo sem nenhum movimento não conta como não contado", () => {
  const a = apurarCmv([
    insumo("mussarela", { inicial: saldo(10, 30), final: saldo(8, 30) }),
    insumo("parado"),
  ]);
  assert.equal(a.tipo, "REAL");
  assert.equal(a.linhas.length, 1);
});

// ---------------------------------------------------------------------------
// Produção: o custo não se conta duas vezes
// ---------------------------------------------------------------------------

test("TRANSFORMAÇÃO SEM DUPLICAR CUSTO: carne crua vira carne preparada", () => {
  // 10 kg de carne crua a R$ 40 entram na panela (R$ 400) e rendem 5,8 kg.
  // No fim da semana sobraram 2 kg da preparada.
  const preparada = custoUnitarioDe(40_000, 5800)!;
  const sobra: Saldo = {
    milesimos: 2000,
    centavos: valorDaQuantidade(2000, preparada),
  };

  const a = apurarCmv([
    insumo("carne crua", {
      inicial: saldo(0, 40),
      compras: saldo(10, 40),
      usadoEmProducao: saldo(10, 40),
      final: saldo(0, 40),
    }),
    insumo("carne preparada", {
      inicial: { milesimos: 0, centavos: 0 },
      produzido: { milesimos: 5800, centavos: 40_000 },
      final: sobra,
    }),
  ]);

  assert.equal(a.tipo, "REAL");
  assert.equal(a.transformacaoLiquida, 0, "a produção se anula no total");

  const crua = a.linhas.find((l) => l.insumoId === "carne crua")!;
  const pronta = a.linhas.find((l) => l.insumoId === "carne preparada")!;
  assert.equal(
    crua.consumoCentavos,
    0,
    "a crua não foi consumida: virou outra",
  );
  assert.equal(pronta.consumoMilesimos, 3800);

  // O que a loja gastou é só o que saiu da preparada: 400,00 − 137,93.
  assert.equal(sobra.centavos, 13_793);
  assert.equal(a.cmv, 40_000 - 13_793);
  // E nunca os R$ 400 da compra MAIS os R$ 400 da produção.
  assert.ok(a.cmv! < 40_000);
});

test("produção com item sem contagem não gera consumo negativo", () => {
  // A crua saiu de um estoque que ninguém contou, sem compra no período.
  const a = apurarCmv([
    insumo("carne crua", { usadoEmProducao: reais(400) }),
    insumo("carne preparada", {
      inicial: { milesimos: 0, centavos: 0 },
      produzido: { milesimos: 5800, centavos: 40_000 },
      final: { milesimos: 2000, centavos: 13_793 },
    }),
  ]);
  const crua = a.linhas.find((l) => l.insumoId === "carne crua")!;
  assert.equal(crua.consumoCentavos, 0);
  assert.equal(a.cmv, 40_000 - 13_793);
});

// ---------------------------------------------------------------------------
// O que entra e o que não entra no número
// ---------------------------------------------------------------------------

test("perda registrada fica DENTRO do CMV, e aparece à parte", () => {
  const a = apurarCmv([
    insumo("mussarela", {
      inicial: saldo(10, 30),
      final: saldo(6, 30),
      perdas: 3000,
    }),
  ]);
  assert.equal(a.cmv, 12_000);
  assert.equal(a.saidas.perdas, 3000);
});

test("consumo interno e doação saem do CMV só quando a regra manda", () => {
  const dados = [
    insumo("mussarela", {
      inicial: saldo(10, 30),
      final: saldo(6, 30),
      consumoInterno: 1500,
      doacoes: 500,
    }),
  ];

  assert.equal(apurarCmv(dados).cmv, 12_000);

  const fora = apurarCmv(dados, {
    ...REGRAS_PADRAO,
    consumoInternoNoCmv: false,
    doacoesNoCmv: false,
  });
  assert.equal(fora.cmv, 10_000);
  assert.deepEqual(fora.foraDoCmv, {
    embalagens: 0,
    consumoInterno: 1500,
    doacoes: 500,
  });
  // A conciliação fecha: o que saiu do número mais o número dá o consumo.
  assert.equal(
    fora.cmv! + fora.foraDoCmv.consumoInterno + fora.foraDoCmv.doacoes,
    fora.consumoTotal,
  );
});

test("embalagem sai do CMV quando configurado, e categoria fora nunca entra", () => {
  const dados = [
    insumo("mussarela", {
      categoria: "Queijos",
      inicial: saldo(10, 30),
      final: saldo(6, 30),
    }),
    insumo("caixa 35", {
      categoria: "Embalagens",
      inicial: reais(200),
      final: reais(150),
    }),
    insumo("detergente", {
      categoria: "Limpeza",
      inicial: reais(80),
      final: reais(20),
    }),
  ];

  const a = apurarCmv(dados, {
    ...REGRAS_PADRAO,
    categoriasForaDoCmv: ["Limpeza"],
    categoriasDeEmbalagem: ["Embalagens"],
    embalagensNoCmv: false,
  });

  assert.equal(a.itens.foraDoEscopo, 1);
  assert.equal(a.consumoTotal, 12_000 + 5000);
  assert.equal(a.foraDoCmv.embalagens, 5000);
  assert.equal(a.cmv, 12_000);
  assert.equal(a.tipo, "REAL");
});

test("as categorias somam o consumo total", () => {
  const a = apurarCmv([
    insumo("mussarela", {
      categoria: "Queijos",
      inicial: saldo(10, 30),
      final: saldo(6, 30),
    }),
    insumo("calabresa", {
      categoria: "Proteínas",
      inicial: saldo(5, 20),
      final: saldo(2, 20),
    }),
  ]);
  assert.equal(
    a.categorias.reduce((s, c) => s + c.consumo, 0),
    a.consumoTotal,
  );
  assert.equal(a.categorias[0].categoria, "Queijos");
  assert.equal(a.categorias[0].participacaoBps, 6667);
});

// ---------------------------------------------------------------------------
// Consolidar
// ---------------------------------------------------------------------------

test("o consolidado divide os totais — nunca tira a média dos percentuais", () => {
  // Semana fraca com 50%, semana forte com 30%.
  const fraca = { cmv: emCentavos(5000), receita: emCentavos(10_000) };
  const forte = { cmv: emCentavos(27_000), receita: emCentavos(90_000) };

  const consolidado = consolidarIndicadores([fraca, forte], 3800);

  assert.equal(consolidado.percentualBps, 3200, "32.000 ÷ 100.000");
  assert.notEqual(consolidado.percentualBps, 4000, "e não a média, 40%");
});

test("CONSOLIDAÇÃO ENTRE CNPJs: soma valor a valor, uma divisão só", () => {
  const empresas = [
    { cmv: emCentavos(12_000), receita: emCentavos(40_000) },
    { cmv: emCentavos(9000), receita: emCentavos(20_000) },
    { cmv: emCentavos(9000), receita: emCentavos(15_000) },
  ];
  const grupo = consolidarIndicadores(empresas, 3800);
  assert.equal(grupo.cmv, emCentavos(30_000));
  assert.equal(grupo.receita, emCentavos(75_000));
  assert.equal(grupo.percentualBps, 4000);
});

test("uma parte sem dado tira o percentual do conjunto", () => {
  const c = consolidarIndicadores(
    [
      { cmv: emCentavos(5000), receita: emCentavos(10_000) },
      { cmv: null, receita: emCentavos(90_000) },
    ],
    3800,
  );
  assert.equal(c.percentualBps, null);
  assert.equal(c.situacao, "SEM_DADO");
});

test("o conjunto herda o pior tipo", () => {
  assert.equal(tipoDoConjunto(["REAL", "REAL"]), "REAL");
  assert.equal(tipoDoConjunto(["REAL", "ESTIMADO"]), "ESTIMADO");
  assert.equal(tipoDoConjunto(["REAL", "INDISPONIVEL"]), "INDISPONIVEL");
  assert.equal(tipoDoConjunto([]), "INDISPONIVEL");
});

// ---------------------------------------------------------------------------
// Teórico
// ---------------------------------------------------------------------------

test("CMV COM FICHA TÉCNICA INCOMPLETA: o teórico cobre só parte da receita", () => {
  const t = apurarTeorico({
    custoDasVendas: emCentavos(3000),
    custoDosEstornos: emCentavos(200),
    receitaCoberta: emCentavos(8000),
    receitaTotal: emCentavos(20_000),
  });
  assert.equal(t.custo, emCentavos(2800));
  assert.equal(t.coberturaBps, 4000, "40% da receita tem custo de ficha");
  // Sobre a parte coberta — nunca extrapolado para os R$ 20.000.
  assert.equal(t.percentualBps, 3500);
});

test("sem nenhuma baixa de ficha, o teórico não existe", () => {
  const t = apurarTeorico({
    custoDasVendas: 0,
    custoDosEstornos: 0,
    receitaCoberta: 0,
    receitaTotal: emCentavos(20_000),
  });
  assert.equal(t.custo, null);
  assert.equal(t.percentualBps, null);
  assert.equal(t.coberturaBps, 0);
  assert.ok(t.motivo);
});
