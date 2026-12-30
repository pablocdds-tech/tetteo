import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  entradaDeVendas,
  entradaDoMovimento,
  LIMITE_DE_DIAS,
  saidaDeVendas,
  saidaDoMovimento,
  saiposLidaAte,
  type PulsoLido,
  type VendasLidas,
} from "./agente";

const AGORA = new Date("2026-11-04T18:00:00Z"); // 15:00 em Brasília

const vinculo = (cursor: string | null, coberturaDesde: string | null) => ({
  cursor,
  coberturaDesde,
});

/**
 * O que `consultarVendas` devolve, com campos A MAIS de propósito: nome de
 * pessoa, erro interno e identificadores não podem atravessar a ferramenta.
 */
function vendasDoServico(troca: Partial<VendasLidas> = {}) {
  return {
    dias: [
      { data: "2026-11-03", quantidade: 1, canceladas: 0, centavos: 10_000 },
      { data: "2026-11-04", quantidade: 2, canceladas: 1, centavos: 8_000 },
    ],
    quantidade: 3,
    canceladas: 1,
    centavos: 18_000,
    origens: [
      { nome: "Balcão", quantidade: 2, canceladas: 1, centavos: 15_000 },
      { nome: "Aplicativo", quantidade: 1, canceladas: 0, centavos: 3_000 },
    ],
    modalidades: [
      { nome: "Balcão", quantidade: 3, canceladas: 1, centavos: 18_000 },
    ],
    semDetalhamento: 0,
    vinculos: [
      {
        ...vinculo("2026-11-04T14:30:00", "2026-10-01"),
        unidadeId: "u1",
        unidade: { nome: "Loja Centro" },
        ultimoErro: "Falha interna SIGILOSA da integração",
        ultimoSucessoEm: AGORA,
      },
    ],
    incompleto: false,
    referencia: {
      totalCentavos: 18_000,
      informadaPor: { nome: "Fulana SIGILOSA" },
    },
    conferencia: { estado: "bateu", diferenca: 0 },
    automatico: true,
    ...troca,
  };
}

describe("as entradas das ferramentas do Analytics", () => {
  it("vendas do período: datas no formato certo e unidade opcional", () => {
    assert.deepEqual(
      entradaDeVendas.parse({ de: "2026-11-01", ate: "2026-11-04" }),
      { de: "2026-11-01", ate: "2026-11-04" },
    );
    assert.equal(
      entradaDeVendas.parse({
        de: "2026-11-01",
        ate: "2026-11-04",
        unidade: " Centro ",
      }).unidade,
      "Centro",
    );
    for (const ruim of [
      { de: "ontem", ate: "2026-11-04" },
      { de: "2026-11-01" },
      { de: "2026-11-01", ate: "04/11/2026" },
      { de: "2026-11-01", ate: "2026-11-04", organizacao: "outra" },
      { de: "2026-11-01", ate: "2026-11-04", unidade: "" },
    ]) {
      assert.equal(entradaDeVendas.safeParse(ruim).success, false);
    }
    const erro = entradaDeVendas.safeParse({ de: "ontem", ate: "2026-11-04" });
    assert.equal(erro.error?.issues[0].message, "use o formato AAAA-MM-DD");
  });

  it("movimento de hoje: só a unidade, opcional; nada além", () => {
    assert.deepEqual(entradaDoMovimento.parse({}), {});
    assert.equal(entradaDoMovimento.safeParse({ dia: "x" }).success, false);
  });
});

describe("vendas do período: o que sai", () => {
  it("devolve só os campos combinados, com dinheiro em centavos e em reais", () => {
    const saida = saidaDeVendas({
      dados: vendasDoServico(),
      de: "2026-11-03",
      ate: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida, {
      unidade: "Loja Centro",
      fonte: "Saipos",
      lidoEm: "2026-11-04 15:00",
      fuso: "horário de Brasília",
      periodo: { de: "2026-11-03", ate: "2026-11-04" },
      incompleto: false,
      saiposLidaAte: "2026-11-04 14:30",
      total: { vendas: 3, canceladas: 1, centavos: 18_000, reais: "R$ 180,00" },
      ticketMedio: { centavos: 6_000, reais: "R$ 60,00" },
      detalhePor: "dia",
      detalhe: [
        {
          dia: "2026-11-03",
          vendas: 1,
          canceladas: 0,
          centavos: 10_000,
          reais: "R$ 100,00",
        },
        {
          dia: "2026-11-04",
          vendas: 2,
          canceladas: 1,
          centavos: 8_000,
          reais: "R$ 80,00",
        },
      ],
      canais: [
        {
          nome: "Balcão",
          vendas: 2,
          canceladas: 1,
          centavos: 15_000,
          reais: "R$ 150,00",
        },
        {
          nome: "Aplicativo",
          vendas: 1,
          canceladas: 0,
          centavos: 3_000,
          reais: "R$ 30,00",
        },
      ],
      modalidades: [
        {
          nome: "Balcão",
          vendas: 3,
          canceladas: 1,
          centavos: 18_000,
          reais: "R$ 180,00",
        },
      ],
      vendasSemDetalheDeCanal: 0,
    });
    // Nome de pessoa e erro interno do serviço não atravessam.
    assert.equal(JSON.stringify(saida).includes("SIGILOSA"), false);
  });

  it("o ticket médio é arredondado pelo código e some sem venda", () => {
    const tres = saidaDeVendas({
      dados: vendasDoServico({ quantidade: 3, centavos: 10_000 }),
      de: "2026-11-03",
      ate: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(tres.ticketMedio, { centavos: 3_333, reais: "R$ 33,33" });

    const nenhuma = saidaDeVendas({
      dados: vendasDoServico({
        dias: [],
        quantidade: 0,
        canceladas: 0,
        centavos: 0,
      }),
      de: "2026-11-03",
      ate: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(nenhuma.ticketMedio, null);
    assert.deepEqual(nenhuma.detalhe, []);
  });

  it("período incompleto sai marcado e com aviso", () => {
    const saida = saidaDeVendas({
      dados: vendasDoServico({ incompleto: true }),
      de: "2026-11-03",
      ate: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(saida.incompleto, true);
    assert.match(saida.aviso ?? "", /podem estar faltando/);
  });

  it("período longo sai por mês, com a soma feita pelo código", () => {
    const dias = Array.from({ length: LIMITE_DE_DIAS + 1 }, (_, i) => {
      const data = new Date(Date.UTC(2026, 0, 1 + i))
        .toISOString()
        .slice(0, 10);
      return {
        data,
        quantidade: 1,
        canceladas: i === 0 ? 1 : 0,
        centavos: 100,
      };
    });
    const saida = saidaDeVendas({
      dados: vendasDoServico({
        dias,
        quantidade: dias.length,
        centavos: 6_300,
      }),
      de: "2026-01-01",
      ate: "2026-03-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(saida.detalhePor, "mes");
    assert.deepEqual(saida.detalhe, [
      {
        mes: "2026-01",
        vendas: 31,
        canceladas: 1,
        centavos: 3_100,
        reais: "R$ 31,00",
      },
      {
        mes: "2026-02",
        vendas: 28,
        canceladas: 0,
        centavos: 2_800,
        reais: "R$ 28,00",
      },
      {
        mes: "2026-03",
        vendas: 4,
        canceladas: 0,
        centavos: 400,
        reais: "R$ 4,00",
      },
    ]);
    // No limite exato, ainda sai por dia.
    const noLimite = saidaDeVendas({
      dados: vendasDoServico({ dias: dias.slice(0, LIMITE_DE_DIAS) }),
      de: "2026-01-01",
      ate: "2026-03-03",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.equal(noLimite.detalhePor, "dia");
    assert.equal(noLimite.detalhe.length, LIMITE_DE_DIAS);
  });

  it("um ano inteiro cabe com folga no limite de 16.000 caracteres", () => {
    const dias = Array.from({ length: 366 }, (_, i) => ({
      data: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      quantidade: 250,
      canceladas: 12,
      centavos: 1_234_567,
    }));
    const saida = saidaDeVendas({
      dados: vendasDoServico({ dias }),
      de: "2026-01-01",
      ate: "2027-01-01",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.ok(JSON.stringify(saida).length < 4_000);
  });
});

describe("até quando a Saipos foi lida", () => {
  it("vale a unidade mais atrasada", () => {
    assert.equal(
      saiposLidaAte([
        vinculo("2026-11-04T14:30:00", "2026-10-01"),
        vinculo("2026-11-03T23:00:00", "2026-10-01"),
      ]),
      "2026-11-03 23:00",
    );
  });

  it("sem leitura em alguma unidade, ou sem vínculo, não afirma nada", () => {
    assert.equal(saiposLidaAte([]), null);
    assert.equal(
      saiposLidaAte([
        vinculo("2026-11-04T14:30:00", "2026-10-01"),
        vinculo(null, null),
      ]),
      null,
    );
  });
});

describe("movimento de hoje: o que sai", () => {
  function pulsoDoServico(troca: Partial<PulsoLido> = {}) {
    const horas = Array.from({ length: 24 }, (_, hora) => ({
      hora,
      centavos: 0,
      quantidade: 0,
    }));
    horas[10] = { hora: 10, centavos: 5_000, quantidade: 1 };
    horas[13] = { hora: 13, centavos: 3_000, quantidade: 1 };
    return {
      anteriorDe: "2026-10-28",
      anteriorAte: "2026-10-28",
      anteriorCentavos: 4_000,
      anteriorQuantidade: 1,
      horas,
      horasAnteriores: horas,
      ultimaVendaEm: new Date("2026-11-04T16:30:00Z"),
      hoje: true,
      provisorio: true,
      ...troca,
    };
  }

  it("soma o dia, lista só as horas com venda e compara com a semana passada", () => {
    const saida = saidaDoMovimento({
      pulso: pulsoDoServico(),
      vendas: vendasDoServico({ canceladas: 1 }),
      hoje: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida, {
      unidade: "Loja Centro",
      fonte: "Saipos",
      lidoEm: "2026-11-04 15:00",
      fuso: "horário de Brasília",
      dia: "2026-11-04",
      emAndamento: true,
      aviso:
        "O dia ainda está em andamento: a Saipos pode não ter entregado as últimas vendas.",
      saiposLidaAte: "2026-11-04 14:30",
      ultimaVendaRecebida: "2026-11-04 13:30",
      total: { vendas: 2, canceladas: 1, centavos: 8_000, reais: "R$ 80,00" },
      porHora: [
        { hora: "10h", vendas: 1, centavos: 5_000, reais: "R$ 50,00" },
        { hora: "13h", vendas: 1, centavos: 3_000, reais: "R$ 30,00" },
      ],
      semanaPassadaAteOMesmoHorario: {
        dia: "2026-10-28",
        vendas: 1,
        centavos: 4_000,
        reais: "R$ 40,00",
      },
      comparacao: {
        diferenca: { centavos: 4_000, reais: "R$ 40,00" },
        percentual: 100,
      },
    });
    assert.equal(JSON.stringify(saida).includes("SIGILOSA"), false);
  });

  it("o percentual sai com uma casa e some quando a base é zero", () => {
    const umTerco = saidaDoMovimento({
      pulso: pulsoDoServico({ anteriorCentavos: 6_000 }),
      vendas: vendasDoServico(),
      hoje: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(umTerco.comparacao, {
      diferenca: { centavos: 2_000, reais: "R$ 20,00" },
      percentual: 33.3,
    });

    const semBase = saidaDoMovimento({
      pulso: pulsoDoServico({ anteriorCentavos: 0, anteriorQuantidade: 0 }),
      vendas: vendasDoServico(),
      hoje: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(semBase.comparacao, {
      diferenca: { centavos: 8_000, reais: "R$ 80,00" },
      percentual: null,
    });
  });

  it("sem cobertura da semana passada, não compara e diz por quê", () => {
    for (const vinculos of [
      [vinculo("2026-11-04T14:30:00", "2026-11-01")],
      [vinculo("2026-11-04T14:30:00", null)],
      [],
    ]) {
      const saida = saidaDoMovimento({
        pulso: pulsoDoServico(),
        vendas: vendasDoServico({ vinculos }),
        hoje: "2026-11-04",
        unidade: "Loja Centro",
        agora: AGORA,
      });
      assert.equal(saida.comparacao, null);
      assert.match(saida.avisoDaComparacao ?? "", /Sem comparação/);
    }
  });

  it("sem venda nenhuma hoje, o total é zero e não há horas", () => {
    const horas = Array.from({ length: 24 }, (_, hora) => ({
      hora,
      centavos: 0,
      quantidade: 0,
    }));
    const saida = saidaDoMovimento({
      pulso: pulsoDoServico({ horas, ultimaVendaEm: null }),
      vendas: vendasDoServico({ canceladas: 0 }),
      hoje: "2026-11-04",
      unidade: "Loja Centro",
      agora: AGORA,
    });
    assert.deepEqual(saida.total, {
      vendas: 0,
      canceladas: 0,
      centavos: 0,
      reais: "R$ 0,00",
    });
    assert.deepEqual(saida.porHora, []);
    assert.equal(saida.ultimaVendaRecebida, null);
  });
});
