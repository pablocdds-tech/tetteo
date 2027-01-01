import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aceitaPorQuantidade,
  calcularProducao,
  chaveDaSaida,
  loteDaChave,
  mediaComAEntrada,
  mediaSemAEntrada,
  ordemDaChave,
  type DadosDaProducao,
  type EntradaDaProducao,
  type SaidaDaProducao,
  type UnidadeDeMedida,
} from "./producao";

const entrou = (
  insumoId: string,
  quantidade: number,
  custo: number,
  perda = 0,
  unidade: UnidadeDeMedida = "KG",
): EntradaDaProducao => ({
  insumoId,
  unidade,
  milesimos: Math.round(quantidade * 1000),
  custoExato: Math.round(custo * 10_000),
  perdaMilesimos: Math.round(perda * 1000),
});

const saiu = (
  insumoId: string,
  quantidade: number,
  unidade: UnidadeDeMedida = "KG",
  peso: number | null = null,
): SaidaDaProducao => ({
  insumoId,
  unidade,
  milesimos: Math.round(quantidade * 1000),
  peso,
});

function calcular(dados: Partial<DadosDaProducao>) {
  const resultado = calcularProducao({
    entradas: [],
    saidas: [],
    criterio: "POR_QUANTIDADE",
    rendimentoEsperadoBps: null,
    ...dados,
  });
  assert.ok(resultado.ok, resultado.ok ? "" : resultado.erro);
  return resultado.producao;
}

/** A invariante: o custo não se cria nem se perde na panela. */
function fecha(p: ReturnType<typeof calcular>) {
  const saidas = p.saidas.reduce((s, x) => s + x.custoCentavos, 0);
  assert.equal(saidas + p.custoDaPerdaCentavos, p.custoDosInsumosCentavos);
  assert.equal(saidas, p.custoTotalCentavos);
}

test("carne de sol: 10 kg crua a R$ 40 viram 5,8 kg preparada a R$ 68,97", () => {
  const p = calcular({
    entradas: [entrou("crua", 10, 40)],
    saidas: [saiu("preparada", 5.8)],
    rendimentoEsperadoBps: 6000,
  });

  assert.equal(p.rendimentoBps, 5800, "58%");
  assert.equal(p.custoDosInsumosCentavos, 40_000);
  assert.equal(p.custoDaPerdaCentavos, 0);
  assert.equal(p.custoTotalCentavos, 40_000, "R$ 400,00");
  assert.equal(p.saidas[0].custoCentavos, 40_000);
  assert.equal(p.saidas[0].custoUnitarioExato, 689_655, "R$ 68,9655 por kg");
  assert.equal(Math.round(p.saidas[0].custoUnitarioExato / 100), 6897);
  assert.equal(p.desvioBps, -200, "rendeu 2 pontos abaixo do esperado");
  assert.deepEqual(p.baseDeCadaSaida, [10_000]);
  fecha(p);
});

test("perda extraordinária de 1 kg (R$ 40) sai do custo do produto", () => {
  const p = calcular({
    entradas: [entrou("crua", 10, 40, 1)],
    saidas: [saiu("preparada", 5.8)],
  });

  assert.equal(p.custoDosInsumosCentavos, 40_000);
  assert.equal(p.custoDaPerdaCentavos, 4_000);
  assert.equal(p.custoTotalCentavos, 36_000);
  assert.equal(p.saidas[0].custoCentavos, 36_000);
  // 360 ÷ 5,8 = 62,0690
  assert.equal(p.saidas[0].custoUnitarioExato, 620_690);
  // O rendimento é sobre o que FOI para o produto: 5,8 ÷ 9.
  assert.equal(p.rendimentoBps, 6444);
  assert.deepEqual(p.baseDeCadaSaida, [9_000]);
  fecha(p);
});

test("coxão mole: 10 kg viram bifes, iscas e aparas, fechando no centavo", () => {
  const p = calcular({
    entradas: [entrou("coxão", 10, 38.9)],
    saidas: [saiu("bife", 6.2), saiu("isca", 2.1), saiu("apara", 0.9)],
  });

  assert.equal(p.custoTotalCentavos, 38_900);
  // 389 × 6,2/9,2 = 262,1522 · × 2,1/9,2 = 88,7935 · × 0,9/9,2 = 38,0543
  // Arredondados: 262,15 + 88,79 + 38,05 = 388,99 — falta um centavo, e ele
  // vai para a maior saída (o bife).
  assert.deepEqual(
    p.saidas.map((s) => s.custoCentavos),
    [26_216, 8_879, 3_805],
  );
  assert.equal(p.rendimentoBps, 9200);
  fecha(p);
});

test("a sobra negativa do arredondamento também sai da maior saída", () => {
  // R$ 2,00 em três pesos iguais: 67 + 67 + 67 = 201 — um centavo a mais,
  // que sai da maior saída (no empate, a primeira).
  const q = calcular({
    entradas: [entrou("a", 1, 2)],
    saidas: [
      saiu("x", 1, "KG", 1),
      saiu("y", 1, "KG", 1),
      saiu("z", 1, "KG", 1),
    ],
    criterio: "POR_PESO",
  });
  assert.deepEqual(
    q.saidas.map((s) => s.custoCentavos),
    [66, 67, 67],
  );
  fecha(q);
});

test("por peso: aparas com peso zero não carregam custo", () => {
  const p = calcular({
    entradas: [entrou("coxão", 10, 40)],
    saidas: [
      saiu("bife", 6, "KG", 80),
      saiu("isca", 2, "KG", 20),
      saiu("apara", 1, "KG", 0),
    ],
    criterio: "POR_PESO",
  });

  assert.deepEqual(
    p.saidas.map((s) => s.custoCentavos),
    [32_000, 8_000, 0],
  );
  assert.equal(p.saidas[2].custoUnitarioExato, 0);
  assert.equal(p.saidas[0].participacaoBps, 8000);
  fecha(p);
});

test("saídas em unidades diferentes exigem o peso informado", () => {
  const saidas = [saiu("molho", 4, "L"), saiu("pote", 10, "UN")];
  assert.equal(aceitaPorQuantidade(saidas), false);

  const semPeso = calcularProducao({
    entradas: [entrou("tomate", 5, 6)],
    saidas,
    criterio: "POR_QUANTIDADE",
    rendimentoEsperadoBps: null,
  });
  assert.equal(semPeso.ok, false);

  const p = calcular({
    entradas: [entrou("tomate", 5, 6)],
    saidas: [saiu("molho", 4, "L", 3), saiu("pote", 10, "UN", 1)],
    criterio: "POR_PESO",
  });
  assert.deepEqual(
    p.saidas.map((s) => s.custoCentavos),
    [2_250, 750],
  );
  // kg → litro e unidade: rendimento em % não existe.
  assert.equal(p.rendimentoBps, null);
  assert.deepEqual(p.baseDeCadaSaida, [null, null]);
  fecha(p);
});

test("gramas e quilos se somam; farinha em kg e disco em unidade não têm rendimento", () => {
  const p = calcular({
    entradas: [entrou("farinha", 10, 5), entrou("sal", 200, 0.002, 0, "G")],
    saidas: [saiu("massa", 15.8)],
  });
  // 15,8 ÷ 10,2
  assert.equal(p.rendimentoBps, 15490);
  assert.deepEqual(p.baseDeCadaSaida, [10_200]);
  fecha(p);

  const discos = calcular({
    entradas: [entrou("farinha", 10, 5)],
    saidas: [saiu("disco", 60, "UN")],
    rendimentoEsperadoBps: 9000,
  });
  assert.equal(discos.rendimentoBps, null);
  assert.equal(discos.desvioBps, null, "sem rendimento não há desvio");
  // R$ 50 ÷ 60 discos = 0,8333
  assert.equal(discos.saidas[0].custoUnitarioExato, 8_333);
  fecha(discos);
});

test("nenhuma saída é erro, e nenhuma entrada também", () => {
  const semSaida = calcularProducao({
    entradas: [entrou("crua", 10, 40)],
    saidas: [],
    criterio: "POR_QUANTIDADE",
    rendimentoEsperadoBps: null,
  });
  assert.equal(semSaida.ok, false);
  assert.match(semSaida.ok ? "" : semSaida.erro, /rendeu/);

  const semEntrada = calcularProducao({
    entradas: [],
    saidas: [saiu("preparada", 5)],
    criterio: "POR_QUANTIDADE",
    rendimentoEsperadoBps: null,
  });
  assert.equal(semEntrada.ok, false);
});

test("recusa o que não faz sentido", () => {
  const recusa = (dados: Partial<DadosDaProducao>) => {
    const r = calcularProducao({
      entradas: [entrou("crua", 10, 40)],
      saidas: [saiu("preparada", 5)],
      criterio: "POR_QUANTIDADE",
      rendimentoEsperadoBps: null,
      ...dados,
    });
    assert.equal(r.ok, false);
  };

  recusa({ entradas: [entrou("crua", 10, 40, 11)] }); // perda maior que a entrada
  recusa({ entradas: [entrou("crua", 10, 40, 10)] }); // tudo perdido
  recusa({ entradas: [entrou("crua", 0, 40)] });
  recusa({ saidas: [saiu("preparada", 0)] });
  recusa({ saidas: [saiu("crua", 5)] }); // entra e sai o mesmo insumo
  recusa({ entradas: [entrou("crua", 5, 40), entrou("crua", 5, 40)] });
  recusa({ saidas: [saiu("p", 2), saiu("p", 3)] });
  recusa({ criterio: "POR_PESO" }); // sem peso nenhum
});

test("insumo sem custo é avisado, e o custo nunca é criado", () => {
  const p = calcular({
    entradas: [entrou("crua", 10, 40), entrou("tempero", 0.3, 0)],
    saidas: [saiu("preparada", 5.8)],
  });
  assert.deepEqual(p.insumosSemCusto, ["tempero"]);
  assert.equal(p.custoTotalCentavos, 40_000);
  fecha(p);
});

test("o custo nunca é criado nem perdido, em números quebrados", () => {
  // Varredura: quantidades e custos que não dividem redondo.
  for (let i = 1; i <= 60; i++) {
    const p = calcular({
      entradas: [
        entrou(
          "a",
          3.333 + i * 0.417,
          17.3719 + i * 0.0031,
          i % 4 === 0 ? 0.25 : 0,
        ),
        entrou("b", 1.001 + i * 0.013, 9.99),
      ],
      saidas: [
        saiu("x", 1.7 + i * 0.111),
        saiu("y", 0.333 + i * 0.007),
        saiu("z", 0.05),
      ],
    });
    fecha(p);
    assert.ok(p.saidas.every((s) => s.custoCentavos >= 0));
  }
});

test("média ponderada: a regra da nota de entrada", () => {
  // 100 kg a R$ 30 + 2 kg a R$ 50 → R$ 30,3922
  assert.equal(mediaComAEntrada(100_000, 300_000, 2_000, 500_000), 303_922);
  // Sem saldo, ou sem custo anterior, a entrada vira a média.
  assert.equal(mediaComAEntrada(0, 300_000, 2_000, 500_000), 500_000);
  assert.equal(mediaComAEntrada(-500, 300_000, 2_000, 500_000), 500_000);
  assert.equal(mediaComAEntrada(10_000, 0, 2_000, 500_000), 500_000);
});

test("desfazer a entrada devolve a média de antes", () => {
  const depois = mediaComAEntrada(100_000, 300_000, 2_000, 500_000);
  const antes = mediaSemAEntrada(102_000, depois, 2_000, 500_000);
  // O arredondamento de ida e volta pode custar um décimo de milésimo.
  assert.ok(Math.abs((antes ?? 0) - 300_000) <= 1);
  // Sem saldo restante não há média para recalcular.
  assert.equal(mediaSemAEntrada(2_000, 500_000, 2_000, 500_000), null);
  assert.equal(mediaSemAEntrada(1_000, 500_000, 2_000, 500_000), null);
});

test("a chave do lote junta as saídas de uma produção", () => {
  const chave = chaveDaSaida("3f1c-abcd_9a", 2);
  assert.equal(chave, "3f1c-abcd_9a#2");
  assert.equal(loteDaChave(chave), "3f1c-abcd_9a");
  assert.equal(ordemDaChave(chave), 2);
  assert.equal(loteDaChave("sem-sufixo"), "sem-sufixo");
  assert.equal(ordemDaChave("sem-sufixo"), 1);
});
