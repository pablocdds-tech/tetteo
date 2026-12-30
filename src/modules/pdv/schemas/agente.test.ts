import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { DetalheCaixa, HistoricoCaixas } from "../caixa-types";
import {
  entradaDoCaixa,
  entradaSoUnidade,
  LIMITE_DE_LANCAMENTOS,
  saidaDoCaixa,
  saidaDosCaixas,
  saidaDosPedidos,
} from "./agente";

const AGORA = new Date("2026-11-04T18:00:00Z"); // 15:00 em Brasília
const CAIXA = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";

describe("as entradas das ferramentas do PDV", () => {
  it("só a unidade, opcional; nada além", () => {
    assert.deepEqual(entradaSoUnidade.parse({}), {});
    assert.deepEqual(entradaSoUnidade.parse({ unidade: " Centro " }), {
      unidade: "Centro",
    });
    assert.equal(entradaSoUnidade.safeParse({ pagina: 2 }).success, false);
  });

  it("conferir caixa exige o identificador completo", () => {
    assert.deepEqual(entradaDoCaixa.parse({ caixa: CAIXA }), { caixa: CAIXA });
    for (const ruim of [
      {},
      { caixa: "3F2B8C1E" },
      { caixa: CAIXA, outro: 1 },
    ]) {
      assert.equal(entradaDoCaixa.safeParse(ruim).success, false);
    }
    const erro = entradaDoCaixa.safeParse({ caixa: "3F2B8C1E" });
    assert.match(erro.error?.issues[0].message ?? "", /identificador completo/);
  });
});

describe("pedidos em andamento: o que sai", () => {
  it("devolve etapas com o nome da tela, os mais antigos e o faturamento", () => {
    // O que o serviço devolve, com campos a mais de propósito.
    const doServico = {
      hoje: "2026-11-04",
      de: "2026-10-29",
      atualizadoEm: AGORA.toISOString(),
      faturamentoHoje: 5_500,
      faturamentoSemana: 12_000,
      vendasHoje: 2,
      vendasSemana: 5,
      pedidosSemana: 7,
      etapas: [
        { status: "COZINHA", quantidade: 2 },
        { status: "SAIU_ENTREGA", quantidade: 1 },
      ],
      aoVivo: 3,
      recentes: [
        { id: "id-interno-1", numero: 41, status: "COZINHA", minutos: 52 },
        {
          id: "id-interno-2",
          numero: 44,
          status: "SAIU_ENTREGA",
          minutos: 9,
        },
      ],
    };
    const saida = saidaDosPedidos({
      resumo: doServico,
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida, {
      unidade: "Loja Centro",
      fonte: "PDV do Tetteo",
      lidoEm: "2026-11-04 15:00",
      fuso: "horário de Brasília",
      pedidosEmAndamento: 3,
      porEtapa: [
        { etapa: "Na cozinha", pedidos: 2 },
        { etapa: "Saiu para entrega", pedidos: 1 },
      ],
      maisAntigosEmAberto: [
        { numero: 41, etapa: "Na cozinha", minutos: 52 },
        { numero: 44, etapa: "Saiu para entrega", minutos: 9 },
      ],
      hoje: {
        dia: "2026-11-04",
        vendas: 2,
        centavos: 5_500,
        reais: "R$ 55,00",
      },
      ultimosSeteDias: {
        de: "2026-10-29",
        ate: "2026-11-04",
        vendas: 5,
        centavos: 12_000,
        reais: "R$ 120,00",
      },
    });
    // O identificador interno do pedido não sai: o dono fala pelo número.
    assert.equal(JSON.stringify(saida).includes("id-interno"), false);
  });

  it("sem pedido aberto, as listas saem vazias", () => {
    const saida = saidaDosPedidos({
      resumo: {
        hoje: "2026-11-04",
        de: "2026-10-29",
        faturamentoHoje: 0,
        faturamentoSemana: 0,
        vendasHoje: 0,
        vendasSemana: 0,
        etapas: [],
        aoVivo: 0,
        recentes: [],
      },
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(saida.pedidosEmAndamento, 0);
    assert.deepEqual(saida.porEtapa, []);
    assert.deepEqual(saida.maisAntigosEmAberto, []);
    assert.equal(saida.hoje.reais, "R$ 0,00");
  });
});

describe("caixas recentes: o que sai", () => {
  it("devolve identificador, horários e valores — sem o operador", () => {
    const historico: HistoricoCaixas = {
      itens: [
        {
          id: CAIXA,
          abertoEm: "2026-11-04T13:00:00.000Z",
          fechadoEm: null,
          operador: "Operadora SIGILOSA",
          saldoInicialCentavos: 10_000,
          valorContadoCentavos: null,
        },
        {
          id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
          abertoEm: "2026-11-03T13:00:00.000Z",
          fechadoEm: "2026-11-04T02:10:00.000Z",
          operador: "Operador SIGILOSO",
          saldoInicialCentavos: 5_000,
          valorContadoCentavos: 31_250,
        },
      ],
      total: 37,
      pagina: 1,
      porPagina: 10,
    };
    const saida = saidaDosCaixas({
      historico,
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida, {
      unidade: "Loja Centro",
      fonte: "PDV do Tetteo",
      lidoEm: "2026-11-04 15:00",
      fuso: "horário de Brasília",
      caixasNaUnidade: 37,
      caixas: [
        {
          caixa: CAIXA,
          codigo: "3F2B8C1E",
          situacao: "aberto",
          abertoEm: "2026-11-04 10:00",
          fechadoEm: null,
          saldoInicial: { centavos: 10_000, reais: "R$ 100,00" },
          valorContado: null,
        },
        {
          caixa: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
          codigo: "9A8B7C6D",
          situacao: "fechado",
          abertoEm: "2026-11-03 10:00",
          fechadoEm: "2026-11-03 23:10",
          saldoInicial: { centavos: 5_000, reais: "R$ 50,00" },
          valorContado: { centavos: 31_250, reais: "R$ 312,50" },
        },
      ],
    });
    assert.equal(JSON.stringify(saida).includes("SIGILOS"), false);
  });
});

describe("conferir caixa: o que sai", () => {
  const totais = (pix: number, dinheiro: number) => ({
    pagamentos: { DINHEIRO: dinheiro, PIX: pix, CREDITO: 0, DEBITO: 0 },
    subtotalCentavos: pix + dinheiro,
    descontoCentavos: 0,
    taxaCentavos: 0,
    freteCentavos: 0,
    totalCentavos: pix + dinheiro,
  });

  function caixaDoServico(troca: Partial<DetalheCaixa> = {}): DetalheCaixa {
    return {
      id: CAIXA,
      abertoEm: "2026-11-04T13:00:00.000Z",
      fechadoEm: "2026-11-04T17:30:00.000Z",
      operador: "Operadora SIGILOSA",
      localEstoqueId: "local-interno",
      saldoInicialCentavos: 10_000,
      saldoEsperadoCentavos: 11_000,
      valorContadoCentavos: 10_500,
      diferencaCentavos: -500,
      observacao: "Observação SIGILOSA do fechamento",
      movimentos: [
        {
          id: "m1",
          tipo: "SANGRIA",
          valorCentavos: 2_000,
          motivo: "Troco para o motoboy",
          criadoEm: "2026-11-04T15:00:00.000Z",
        },
      ],
      lancamentos: [
        {
          id: "v1:PIX",
          data: "2026-11-04T16:00:00.000Z",
          descricao: "Pedido Nº 12 (Balcão)",
          valorCentavos: 4_500,
          forma: "PIX",
          tipo: "VENDA",
          usuario: "Atendente SIGILOSO",
        },
        {
          id: "m1",
          data: "2026-11-04T15:00:00.000Z",
          descricao: "Troco  para o\nmotoboy",
          valorCentavos: -2_000,
          forma: "DINHEIRO",
          tipo: "SANGRIA",
          usuario: "Gerente SIGILOSA",
        },
        {
          id: "v0:DINHEIRO",
          data: "2026-11-04T14:00:00.000Z",
          descricao: "Pedido Nº 11 (Delivery)",
          valorCentavos: 3_000,
          forma: "DINHEIRO",
          tipo: "VENDA",
          usuario: "Atendente SIGILOSO",
        },
        {
          id: `${CAIXA}:abertura`,
          data: "2026-11-04T13:00:00.000Z",
          descricao: "Saldo inicial",
          valorCentavos: 10_000,
          forma: "DINHEIRO",
          tipo: "ABERTURA",
          usuario: "Operadora SIGILOSA",
        },
      ],
      resumo: totais(4_500, 3_000),
      modalidades: [
        { modalidade: "BALCAO", totais: totais(4_500, 0) },
        { modalidade: "ENTREGA", totais: totais(0, 3_000) },
      ],
      suprimentosCentavos: 0,
      sangriasCentavos: 2_000,
      ...troca,
    };
  }

  it("devolve a conferência inteira, com os nomes da tela e sem funcionário", () => {
    const saida = saidaDoCaixa({
      caixa: caixaDoServico(),
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida, {
      unidade: "Loja Centro",
      fonte: "PDV do Tetteo",
      lidoEm: "2026-11-04 15:00",
      fuso: "horário de Brasília",
      caixa: CAIXA,
      codigo: "3F2B8C1E",
      situacao: "fechado",
      abertoEm: "2026-11-04 10:00",
      fechadoEm: "2026-11-04 14:30",
      saldoInicial: { centavos: 10_000, reais: "R$ 100,00" },
      totalVendido: { centavos: 7_500, reais: "R$ 75,00" },
      porFormaDePagamento: [
        { forma: "Dinheiro", centavos: 3_000, reais: "R$ 30,00" },
        { forma: "Pix", centavos: 4_500, reais: "R$ 45,00" },
        { forma: "Cartão de crédito", centavos: 0, reais: "R$ 0,00" },
        { forma: "Cartão de débito", centavos: 0, reais: "R$ 0,00" },
      ],
      porModalidade: [
        { modalidade: "Balcão", centavos: 4_500, reais: "R$ 45,00" },
        { modalidade: "Delivery", centavos: 3_000, reais: "R$ 30,00" },
      ],
      suprimentos: { centavos: 0, reais: "R$ 0,00" },
      sangrias: { centavos: 2_000, reais: "R$ 20,00" },
      dinheiroEsperado: { centavos: 11_000, reais: "R$ 110,00" },
      dinheiroContado: { centavos: 10_500, reais: "R$ 105,00" },
      diferenca: { centavos: -500, reais: "-R$ 5,00" },
      lancamentos: [
        {
          horario: "2026-11-04 13:00",
          tipo: "Venda",
          forma: "Pix",
          centavos: 4_500,
          reais: "R$ 45,00",
          descricao: "Pedido Nº 12 (Balcão)",
        },
        {
          horario: "2026-11-04 12:00",
          tipo: "Sangria",
          forma: "Dinheiro",
          centavos: -2_000,
          reais: "-R$ 20,00",
          // O que o operador digitou sai em uma linha só.
          descricao: "Troco para o motoboy",
        },
        {
          horario: "2026-11-04 11:00",
          tipo: "Venda",
          forma: "Dinheiro",
          centavos: 3_000,
          reais: "R$ 30,00",
          descricao: "Pedido Nº 11 (Delivery)",
        },
        {
          horario: "2026-11-04 10:00",
          tipo: "Abertura",
          forma: "Dinheiro",
          centavos: 10_000,
          reais: "R$ 100,00",
          descricao: "Saldo inicial",
        },
      ],
      lancamentosNoCaixa: 4,
    });
    const texto = JSON.stringify(saida);
    assert.equal(texto.includes("SIGILOS"), false);
    assert.equal(texto.includes("local-interno"), false);
  });

  it("caixa aberto e não contado: sem fechamento, sem contado e sem diferença", () => {
    const saida = saidaDoCaixa({
      caixa: caixaDoServico({
        fechadoEm: null,
        valorContadoCentavos: null,
        diferencaCentavos: null,
      }),
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(saida.situacao, "aberto");
    assert.equal(saida.fechadoEm, null);
    assert.equal(saida.dinheiroContado, null);
    assert.equal(saida.diferenca, null);
  });

  it("modalidade desconhecida sai como veio, sem quebrar", () => {
    const saida = saidaDoCaixa({
      caixa: caixaDoServico({
        modalidades: [{ modalidade: "MESA", totais: totais(100, 0) }],
      }),
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida.porModalidade, [
      { modalidade: "MESA", centavos: 100, reais: "R$ 1,00" },
    ]);
  });

  it("caixa cheio: a lista tem teto, prioriza o que não é venda e avisa", () => {
    const base = Date.parse("2026-11-04T13:00:00.000Z");
    const vendas: DetalheCaixa["lancamentos"] = Array.from(
      { length: 300 },
      (_, i) => ({
        id: `v${i}:PIX`,
        data: new Date(base + (i + 1) * 60_000).toISOString(),
        descricao: `Pedido Nº ${i + 1} (Balcão)`,
        valorCentavos: 4_590,
        forma: "PIX",
        tipo: "VENDA",
        usuario: "Atendente SIGILOSO",
      }),
    );
    const sangriaAntiga: DetalheCaixa["lancamentos"][number] = {
      id: "m-antiga",
      data: new Date(base + 30_000).toISOString(),
      descricao: "x".repeat(300),
      valorCentavos: -1_000,
      forma: "DINHEIRO",
      tipo: "SANGRIA",
      usuario: "Gerente SIGILOSA",
    };
    const saida = saidaDoCaixa({
      caixa: caixaDoServico({ lancamentos: [...vendas, sangriaAntiga] }),
      unidade: "Loja Centro",
      agora: AGORA,
    });

    assert.equal(saida.lancamentos.length, LIMITE_DE_LANCAMENTOS);
    assert.equal(saida.lancamentosNoCaixa, 301);
    assert.match(
      saida.avisoDosLancamentos ?? "",
      /A lista traz 50 de 301 lançamentos/,
    );
    // A sangria antiga entra mesmo sendo o lançamento mais velho de todos.
    const sangria = saida.lancamentos.at(-1);
    assert.equal(sangria?.tipo, "Sangria");
    // Descrição comprida é cortada com reticências, à vista.
    assert.equal(sangria?.descricao, `${"x".repeat(100)}…`);
    // As vendas que entram são as mais recentes, da mais nova para a mais velha.
    assert.equal(saida.lancamentos[0].descricao, "Pedido Nº 300 (Balcão)");
    assert.equal(saida.lancamentos[48].descricao, "Pedido Nº 252 (Balcão)");
    // Mesmo no pior caso, a resposta cabe no limite de 16.000 caracteres.
    assert.ok(JSON.stringify(saida).length < 16_000);
  });

  it("no pior caso de texto digitado, a resposta ainda cabe no limite", () => {
    const base = Date.parse("2026-11-04T13:00:00.000Z");
    const sangrias: DetalheCaixa["lancamentos"] = Array.from(
      { length: 80 },
      (_, i) => ({
        id: `m${i}`,
        data: new Date(base + i * 60_000).toISOString(),
        descricao: "Sangria com motivo comprido ".repeat(20),
        valorCentavos: -123_456_789,
        forma: "CREDITO",
        tipo: "SUPRIMENTO",
        usuario: "Gerente SIGILOSA",
      }),
    );
    const saida = saidaDoCaixa({
      caixa: caixaDoServico({ lancamentos: sangrias }),
      unidade: "Unidade com um nome bem comprido para o pior caso",
      agora: AGORA,
    });
    assert.equal(saida.lancamentos.length, LIMITE_DE_LANCAMENTOS);
    assert.ok(JSON.stringify(saida).length < 16_000);
  });
});
