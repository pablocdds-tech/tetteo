import assert from "node:assert/strict";
import { test } from "node:test";

import {
  expandirPorCentro,
  filtrarPorCentro,
  montarDrePorCentro,
  totaisPorCentro,
  type LancamentoComRateio,
} from "./dre-por-centro";

/**
 * O rateio distribui, não cria nem destrói. Cada caso abaixo é uma forma de
 * essa propriedade quebrar — e algumas são sutis o bastante para passarem
 * despercebidas até alguém somar as colunas na mão e perguntar por que o
 * total não bate.
 */

const COZINHA = "centro-cozinha";
const SALAO = "centro-salao";
const DELIVERY = "centro-delivery";

function despesa(parcial: Partial<LancamentoComRateio>): LancamentoComRateio {
  return {
    valor: 100,
    categoria: { nome: "Energia, água e gás", grupoDre: "OCUPACAO" },
    centroCustoId: null,
    regraRateio: null,
    ...parcial,
  };
}

function receita(valor: number, centroCustoId: string | null = null) {
  return {
    valor,
    categoria: { nome: "Vendas no salão", grupoDre: "RECEITA" as const },
    centroCustoId,
    regraRateio: null,
  };
}

test("rateio 60/40 de R$ 100 vira R$ 60 cozinha + R$ 40 salão, e R$ 100 no consolidado", () => {
  const lancamento = despesa({
    valor: 100,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 6000, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 4000, ordem: 1 },
      ],
    },
  });

  const [mozinha, salao] = expandirPorCentro(lancamento);
  assert.equal(mozinha.centroCustoId, COZINHA);
  assert.equal(mozinha.valor, 60);
  assert.equal(salao.centroCustoId, SALAO);
  assert.equal(salao.valor, 40);

  // O consolidado (sem filtro) preserva o total de R$ 100 em OCUPACAO.
  const consolidado = montarDrePorCentro([lancamento], 0);
  const ocupacao = consolidado.despesas.find((b) => b.grupo === "OCUPACAO")!;
  assert.equal(ocupacao.total, 100);

  // Filtro por centro mostra só a fatia daquele centro.
  const soCozinha = montarDrePorCentro([lancamento], 0, {
    centroCustoId: COZINHA,
  });
  assert.equal(
    soCozinha.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    60,
  );
  const soSalao = montarDrePorCentro([lancamento], 0, {
    centroCustoId: SALAO,
  });
  assert.equal(soSalao.despesas.find((b) => b.grupo === "OCUPACAO")?.total, 40);
});

test("R$ 10 com 33,33/33,33/33,34 preserva centavos: 3,34 + 3,33 + 3,33 = 10,00", () => {
  // Esta é a armadilha do rateio: 1/3 em casa decimal corta em 3,33 e some
  // um centavo todo mês. Aqui o resto vai para a primeira fatia, como no
  // dividirEmParcelas.
  const lancamento = despesa({
    valor: 10,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 3333, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 3333, ordem: 1 },
        { centroCustoId: DELIVERY, pontosBase: 3334, ordem: 2 },
      ],
    },
  });

  const fatias = expandirPorCentro(lancamento);
  assert.deepEqual(
    fatias.map((f) => f.valor),
    [3.34, 3.33, 3.33],
  );
  // Soma das fatias bate com o valor original até o centavo.
  const soma = fatias.reduce((s, f) => s + f.valor, 0);
  assert.equal(Math.round(soma * 100), 1000);

  // No consolidado o total é exatamente R$ 10,00, sem centavo a mais nem
  // a menos.
  const consolidado = montarDrePorCentro([lancamento], 0);
  assert.equal(
    consolidado.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    10,
  );
});

test("a ordem das linhas da regra decide onde a sobra cai — e é estável", () => {
  // Inverter a ordem muda quem recebe o centavo extra, mas o total é o
  // mesmo. Guardar `ordem` protege contra a ordem aleatória do findMany.
  const base = {
    valor: 10,
    categoria: {
      nome: "Energia, água e gás",
      grupoDre: "OCUPACAO" as const,
    },
    centroCustoId: null,
  };
  const a: LancamentoComRateio = {
    ...base,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 3333, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 3333, ordem: 1 },
        { centroCustoId: DELIVERY, pontosBase: 3334, ordem: 2 },
      ],
    },
  };
  const b: LancamentoComRateio = {
    ...base,
    regraRateio: {
      linhas: [
        { centroCustoId: DELIVERY, pontosBase: 3334, ordem: 2 },
        { centroCustoId: COZINHA, pontosBase: 3333, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 3333, ordem: 1 },
      ],
    },
  };
  // Deu embaralhado na ordem do array mas o `ordem` guarda a verdade:
  // o resultado é o mesmo.
  assert.deepEqual(expandirPorCentro(a), expandirPorCentro(b));
});

test("regra desativada ainda distribui lançamentos antigos vinculados a ela", () => {
  // `ativa: false` some da lista para novas atribuições. Para quem já
  // aponta, continua distribuindo — senão o resultado do mês passado
  // mudaria porque o dono desativou uma regra hoje. O carimbo do rateio
  // é dado do lançamento; a função pura nem sabe o que é "ativa".
  const lancamento = despesa({
    valor: 100,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 7000, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 3000, ordem: 1 },
      ],
      // Nota: a função não recebe `ativa` de propósito — se recebesse e
      // ignorasse os inativos, apagaria o histórico. Documento aqui.
    },
  });

  const fatias = expandirPorCentro(lancamento);
  assert.deepEqual(
    fatias.map((f) => ({ centro: f.centroCustoId, valor: f.valor })),
    [
      { centro: COZINHA, valor: 70 },
      { centro: SALAO, valor: 30 },
    ],
  );
});

test("lançamento com centro único segue intacto: 100% no centro, zero nos outros", () => {
  // O rateio é uma dimensão a mais. Quem tem centro único não entra no
  // caminho da expansão.
  const lancamento = despesa({
    valor: 200,
    centroCustoId: COZINHA,
    regraRateio: null,
  });

  const fatias = expandirPorCentro(lancamento);
  assert.equal(fatias.length, 1);
  assert.equal(fatias[0].centroCustoId, COZINHA);
  assert.equal(fatias[0].valor, 200);

  const soCozinha = montarDrePorCentro([lancamento], 0, {
    centroCustoId: COZINHA,
  });
  assert.equal(
    soCozinha.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    200,
  );

  const soSalao = montarDrePorCentro([lancamento], 0, {
    centroCustoId: SALAO,
  });
  // O bloco de OCUPACAO ainda existe (o DRE sempre lista os grupos), mas
  // com total zero — nada daquele centro.
  assert.equal(soSalao.despesas.find((b) => b.grupo === "OCUPACAO")?.total, 0);
});

test("lançamento sem centro e sem regra entra no consolidado, some em qualquer filtro", () => {
  // Despesa sem destino identificado: aparece no total da casa, mas
  // não é da cozinha nem do salão. Contar como de algum centro
  // inflaria aquele centro silenciosamente.
  const lancamento = despesa({
    valor: 50,
    centroCustoId: null,
    regraRateio: null,
  });

  const consolidado = montarDrePorCentro([lancamento], 0);
  assert.equal(
    consolidado.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    50,
  );

  const soCozinha = montarDrePorCentro([lancamento], 0, {
    centroCustoId: COZINHA,
  });
  assert.equal(
    soCozinha.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    0,
  );
});

test("DRE consolidado é idêntico ao DRE normal — rateio não reescreve o total", () => {
  const lancamentos: LancamentoComRateio[] = [
    receita(80000, null),
    receita(20000, null),
    // Mesmas R$ 11 000 de ocupação, com rateio em um e centro único no outro:
    despesa({
      valor: 8000,
      regraRateio: {
        linhas: [
          { centroCustoId: COZINHA, pontosBase: 5000, ordem: 0 },
          { centroCustoId: SALAO, pontosBase: 5000, ordem: 1 },
        ],
      },
    }),
    despesa({ valor: 3000, centroCustoId: COZINHA }),
  ];

  const dre = montarDrePorCentro(lancamentos, 30000);
  assert.equal(dre.receitaBruta, 100000);
  assert.equal(dre.despesas.find((b) => b.grupo === "OCUPACAO")?.total, 11000);
  assert.equal(dre.lucroBruto, 100000 - 30000);
});

test("filtro por centro soma centro único + fatia de rateio no mesmo bucket", () => {
  const lancamentos: LancamentoComRateio[] = [
    // 8 000 rateado 50/50 → 4 000 na cozinha
    despesa({
      valor: 8000,
      regraRateio: {
        linhas: [
          { centroCustoId: COZINHA, pontosBase: 5000, ordem: 0 },
          { centroCustoId: SALAO, pontosBase: 5000, ordem: 1 },
        ],
      },
    }),
    // 3 000 inteiros na cozinha
    despesa({ valor: 3000, centroCustoId: COZINHA }),
  ];

  const soCozinha = montarDrePorCentro(lancamentos, 0, {
    centroCustoId: COZINHA,
  });
  // 4 000 + 3 000 = 7 000 na cozinha, independente da origem (regra ou único).
  assert.equal(
    soCozinha.despesas.find((b) => b.grupo === "OCUPACAO")?.total,
    7000,
  );
});

test("totaisPorCentro agrupa valor por centro (rateio + centro único + sem centro)", () => {
  const lancamentos: LancamentoComRateio[] = [
    despesa({
      valor: 100,
      regraRateio: {
        linhas: [
          { centroCustoId: COZINHA, pontosBase: 7000, ordem: 0 },
          { centroCustoId: SALAO, pontosBase: 3000, ordem: 1 },
        ],
      },
    }),
    despesa({ valor: 50, centroCustoId: COZINHA }),
    despesa({ valor: 20, centroCustoId: null }),
  ];

  const totais = totaisPorCentro(lancamentos);
  const pegar = (id: string | null) =>
    totais.find((t) => t.centroCustoId === id)?.valor;
  assert.equal(pegar(COZINHA), 70 + 50);
  assert.equal(pegar(SALAO), 30);
  assert.equal(pegar(null), 20);
  // A soma dos totais bate com a soma dos lançamentos originais.
  assert.equal(
    totais.reduce((s, t) => s + t.valor, 0),
    100 + 50 + 20,
  );
});

test("filtrarPorCentro deixa só os movimentos daquele centro", () => {
  const lancamento = despesa({
    valor: 100,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 6000, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 4000, ordem: 1 },
      ],
    },
  });
  const expandidos = expandirPorCentro(lancamento);
  const soCozinha = filtrarPorCentro(expandidos, COZINHA);
  assert.equal(soCozinha.length, 1);
  assert.equal(soCozinha[0].valor, 60);
});

test("estorno negativo é distribuído mantendo o sinal em cada fatia", () => {
  // Devolução de R$ 100 com a mesma regra: cada centro devolve a mesma
  // proporção que recebeu originalmente.
  const lancamento = despesa({
    valor: -100,
    regraRateio: {
      linhas: [
        { centroCustoId: COZINHA, pontosBase: 6000, ordem: 0 },
        { centroCustoId: SALAO, pontosBase: 4000, ordem: 1 },
      ],
    },
  });
  const fatias = expandirPorCentro(lancamento);
  assert.deepEqual(
    fatias.map((f) => f.valor),
    [-60, -40],
  );
});
