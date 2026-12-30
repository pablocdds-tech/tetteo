import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";

import {
  contextoDoAgente,
  type ContextoDoAgente,
} from "@/core/agente/contexto";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { EntradaInvalida, ErroDeFerramenta } from "@/server/agente/ferramenta";
import { db } from "@/server/db";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";

import { FERRAMENTAS_DO_AGENTE } from "./registro-de-ferramentas-do-agente";

/**
 * AS CINCO FERRAMENTAS, DE PONTA A PONTA, COM BANCO.
 *
 * O relógio é fixo: quarta-feira, 04/11/2026, 15:00 em Brasília. As vendas da
 * Saipos e os registros do PDV são criados em volta desse instante.
 */

const AGORA = new Date("2026-11-04T18:00:00Z");
const OPERADOR = "Operador SIGILOSO";
const CLIENTE = "Cliente SIGILOSO";

type Saida = Record<string, unknown>;

let c: Awaited<ReturnType<typeof criarCenario>>;
let caixaId: string;

const ferramenta = (nome: string) => {
  const achada = FERRAMENTAS_DO_AGENTE.find((f) => f.nome === nome);
  assert.ok(achada, `ferramenta ${nome} não está no registro`);
  return achada;
};

async function contextoDe(
  usuarioId: string,
  unidadePadraoId: string | null,
): Promise<ContextoDoAgente> {
  const contexto = await contextoDoAgente({
    usuarioId,
    unidadePadraoId,
    montar: contextoDeFundo,
    agora: () => AGORA,
  });
  assert.ok(contexto);
  return contexto;
}

const rodar = async (
  nome: string,
  contexto: ContextoDoAgente,
  entrada: unknown,
) => (await ferramenta(nome).rodar(contexto, entrada)) as Saida;

before(async () => {
  await limparBanco();
  c = await criarCenario();
  const { org, centro, diretor } = c;

  // --- Saipos: hoje, ontem e o mesmo dia da semana passada -----------------
  await db.saiposVinculo.create({
    data: {
      organizacaoId: org.id,
      unidadeId: centro.id,
      lojaSaiposId: randomInt(1_000_000, 2_000_000_000),
      coberturaDesde: "2026-10-01",
      cursor: "2026-11-04T14:30:00",
      ultimoSucessoEm: AGORA,
    },
  });
  let externa = 0;
  const vendaSaipos = (
    dataTurno: string,
    criadaEm: string,
    totalCentavos: number,
    origem: string,
    cancelada = false,
  ) =>
    db.saiposVenda.create({
      data: {
        organizacaoId: org.id,
        unidadeId: centro.id,
        vendaExternaId: String(++externa),
        dataTurno,
        totalCentavos,
        cancelada,
        criadaNoSaiposEm: new Date(criadaEm),
        alteradaNoSaiposEm: AGORA,
        origem,
        modalidade: 2,
        canalImportado: true,
      },
    });
  await vendaSaipos("2026-11-04", "2026-11-04T13:00:00Z", 5_000, "Balcão");
  await vendaSaipos("2026-11-04", "2026-11-04T16:30:00Z", 3_000, "Aplicativo");
  await vendaSaipos(
    "2026-11-04",
    "2026-11-04T15:00:00Z",
    99_900,
    "Balcão",
    true,
  );
  await vendaSaipos("2026-11-03", "2026-11-03T15:00:00Z", 10_000, "Balcão");
  // Semana passada: uma antes das 15:00 e uma depois (fora da comparação).
  await vendaSaipos("2026-10-28", "2026-10-28T14:00:00Z", 4_000, "Balcão");
  await vendaSaipos("2026-10-28", "2026-10-28T23:00:00Z", 50_000, "Balcão");

  // --- PDV: um caixa aberto, uma venda entregue e um pedido na cozinha -----
  const local = await db.localEstoque.create({
    data: { unidadeId: centro.id, nome: "Estoque fictício do Duke" },
  });
  const caixa = await db.pdvCaixa.create({
    data: {
      organizacaoId: org.id,
      unidadeId: centro.id,
      localEstoqueId: local.id,
      abertoPorId: diretor.id,
      operador: OPERADOR,
      saldoInicialCentavos: 10_000,
      abertoEm: new Date("2026-11-04T13:00:00Z"),
    },
  });
  caixaId = caixa.id;
  let numero = 0;
  const vendaPdv = async (criadaEm: string, valor: number, etapa: string) => {
    const venda = await db.pdvVenda.create({
      data: {
        organizacaoId: org.id,
        unidadeId: centro.id,
        caixaId: caixa.id,
        chave: randomUUID(),
        payloadHash: "duke-ficticio",
        usuarioId: diretor.id,
        operador: OPERADOR,
        cliente: CLIENTE,
        modalidade: "BALCAO",
        subtotalCentavos: valor,
        descontoCentavos: 0,
        taxaCentavos: 0,
        totalCentavos: valor,
        trocoCentavos: 0,
        itens: [],
        pagamentos: [{ forma: "PIX", valorCentavos: valor }],
        consumo: [],
        status: "CONCLUIDA",
        criadaEm: new Date(criadaEm),
      },
    });
    await db.pdvPedido.create({
      data: {
        organizacaoId: org.id,
        unidadeId: centro.id,
        vendaId: venda.id,
        numero: ++numero,
        status: etapa,
        criadoEm: new Date(criadaEm),
        entregueEm: etapa === "ENTREGUE" ? new Date(criadaEm) : null,
      },
    });
  };
  await vendaPdv("2026-11-04T16:00:00Z", 2_000, "ENTREGUE");
  await vendaPdv("2026-11-04T17:30:00Z", 3_500, "COZINHA");
});

after(async () => {
  await db.$disconnect();
});

describe("o registro de ferramentas do agente", () => {
  test("oferece exatamente as cinco ferramentas da fase 1, sem nome repetido", () => {
    assert.deepEqual(
      FERRAMENTAS_DO_AGENTE.map((f) => f.nome),
      [
        "vendas_do_periodo",
        "movimento_de_hoje",
        "pedidos_em_andamento",
        "caixas_recentes",
        "conferir_caixa",
      ],
    );
    for (const f of FERRAMENTAS_DO_AGENTE) {
      assert.ok(f.descricao.length > 40, `${f.nome} precisa de descrição`);
      const propriedades = f.parametros.properties as Record<string, unknown>;
      // Toda ferramenta aceita a unidade, e ela nunca é obrigatória.
      assert.ok("unidade" in propriedades, `${f.nome} aceita unidade`);
      const obrigatorios = (f.parametros.required as string[]) ?? [];
      assert.equal(obrigatorios.includes("unidade"), false);
    }
  });
});

describe("as ferramentas do Analytics, com banco", () => {
  test("vendas do período: totais, ticket, dias e canais da unidade padrão", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    const saida = await rodar("vendas_do_periodo", contexto, {
      de: "2026-11-03",
      ate: "2026-11-04",
    });
    assert.equal(saida.unidade, "Loja Exemplo Centro");
    assert.equal(saida.fonte, "Saipos");
    assert.equal(saida.lidoEm, "2026-11-04 15:00");
    assert.equal(saida.incompleto, false);
    assert.equal(saida.saiposLidaAte, "2026-11-04 14:30");
    assert.deepEqual(saida.total, {
      vendas: 3,
      canceladas: 1,
      centavos: 18_000,
      reais: "R$ 180,00",
    });
    assert.deepEqual(saida.ticketMedio, { centavos: 6_000, reais: "R$ 60,00" });
    assert.deepEqual(saida.detalhe, [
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
    ]);
    assert.deepEqual(
      (saida.canais as { nome: string; centavos: number }[]).map((canal) => [
        canal.nome,
        canal.centavos,
      ]),
      [
        ["Balcão", 15_000],
        ["Aplicativo", 3_000],
      ],
    );
  });

  test("sem unidade padrão, as vendas somam a rede inteira", async () => {
    const contexto = await contextoDe(c.diretor.id, null);
    const saida = await rodar("vendas_do_periodo", contexto, {
      de: "2026-11-04",
      ate: "2026-11-04",
    });
    assert.equal(
      saida.unidade,
      "Rede inteira (1 unidade: Loja Exemplo Centro)",
    );
    assert.deepEqual(saida.total, {
      vendas: 2,
      canceladas: 1,
      centavos: 8_000,
      reais: "R$ 80,00",
    });
  });

  test("movimento de hoje: soma o dia e compara até o mesmo horário", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    const saida = await rodar("movimento_de_hoje", contexto, {});
    assert.equal(saida.dia, "2026-11-04");
    assert.deepEqual(saida.total, {
      vendas: 2,
      canceladas: 1,
      centavos: 8_000,
      reais: "R$ 80,00",
    });
    assert.deepEqual(saida.porHora, [
      { hora: "10h", vendas: 1, centavos: 5_000, reais: "R$ 50,00" },
      { hora: "13h", vendas: 1, centavos: 3_000, reais: "R$ 30,00" },
    ]);
    // A venda das 20:00 da semana passada fica fora: ainda são 15:00.
    assert.deepEqual(saida.semanaPassadaAteOMesmoHorario, {
      dia: "2026-10-28",
      vendas: 1,
      centavos: 4_000,
      reais: "R$ 40,00",
    });
    assert.deepEqual(saida.comparacao, {
      diferenca: { centavos: 4_000, reais: "R$ 40,00" },
      percentual: 100,
    });
  });

  test("período inválido é recusado antes de qualquer consulta", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    await assert.rejects(
      rodar("vendas_do_periodo", contexto, { de: "ontem", ate: "hoje" }),
      EntradaInvalida,
    );
    for (const periodo of [
      { de: "2026-11-04", ate: "2026-11-03" },
      { de: "2025-01-01", ate: "2026-11-04" },
      { de: "2026-02-30", ate: "2026-03-01" },
    ]) {
      await assert.rejects(
        rodar("vendas_do_periodo", contexto, periodo),
        (erro) =>
          erro instanceof ErroDeFerramenta &&
          erro.message === "Informe datas válidas, em ordem, com até 366 dias.",
      );
    }
  });
});

describe("as ferramentas do PDV, com banco", () => {
  test("pedidos em andamento: etapas, o mais antigo e o faturamento de hoje", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    const saida = await rodar("pedidos_em_andamento", contexto, {});
    assert.equal(saida.fonte, "PDV do Tetteo");
    assert.equal(saida.pedidosEmAndamento, 1);
    assert.deepEqual(saida.porEtapa, [{ etapa: "Na cozinha", pedidos: 1 }]);
    assert.deepEqual(saida.maisAntigosEmAberto, [
      { numero: 2, etapa: "Na cozinha", minutos: 30 },
    ]);
    assert.deepEqual(saida.hoje, {
      dia: "2026-11-04",
      vendas: 2,
      centavos: 5_500,
      reais: "R$ 55,00",
    });
  });

  test("caixas recentes e conferir caixa: a conferência, sem nome de ninguém", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    const recentes = await rodar("caixas_recentes", contexto, {});
    assert.equal(recentes.caixasNaUnidade, 1);
    const [primeiro] = recentes.caixas as Saida[];
    assert.equal(primeiro.caixa, caixaId);
    assert.equal(primeiro.situacao, "aberto");
    assert.deepEqual(primeiro.saldoInicial, {
      centavos: 10_000,
      reais: "R$ 100,00",
    });

    const conferencia = await rodar("conferir_caixa", contexto, {
      caixa: primeiro.caixa,
    });
    assert.equal(conferencia.situacao, "aberto");
    assert.deepEqual(conferencia.totalVendido, {
      centavos: 5_500,
      reais: "R$ 55,00",
    });
    assert.deepEqual(
      (conferencia.porFormaDePagamento as Saida[]).find(
        (f) => f.forma === "Pix",
      ),
      { forma: "Pix", centavos: 5_500, reais: "R$ 55,00" },
    );
    assert.deepEqual(conferencia.porModalidade, [
      { modalidade: "Balcão", centavos: 5_500, reais: "R$ 55,00" },
    ]);
    // Só entrou Pix: o dinheiro esperado na gaveta é o saldo inicial.
    assert.deepEqual(conferencia.dinheiroEsperado, {
      centavos: 10_000,
      reais: "R$ 100,00",
    });
    assert.equal(conferencia.dinheiroContado, null);
    assert.equal(conferencia.diferenca, null);
    assert.equal(conferencia.lancamentosNoCaixa, 3);

    const tudo = JSON.stringify([recentes, conferencia]);
    assert.equal(tudo.includes("SIGILOSO"), false);
  });

  test("caixa que não existe, ou de outro formato, é recusado com frase segura", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    await assert.rejects(
      rodar("conferir_caixa", contexto, { caixa: randomUUID() }),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message === "Caixa não encontrado nesta unidade.",
    );
    await assert.rejects(
      rodar("conferir_caixa", contexto, { caixa: "3F2B8C1E" }),
      EntradaInvalida,
    );
  });

  test("sem unidade, o PDV pede a unidade e lista as que o dono enxerga", async () => {
    const contexto = await contextoDe(c.diretor.id, null);
    for (const nome of ["pedidos_em_andamento", "caixas_recentes"]) {
      await assert.rejects(
        rodar(nome, contexto, {}),
        (erro) =>
          erro instanceof ErroDeFerramenta &&
          erro.message ===
            "Escolha uma unidade para continuar. Unidades disponíveis: Loja Exemplo Centro.",
      );
    }
    // Pedindo pelo nome — até por um pedaço dele — funciona.
    const saida = await rodar("pedidos_em_andamento", contexto, {
      unidade: "centro",
    });
    assert.equal(saida.unidade, "Loja Exemplo Centro");
    assert.equal(saida.pedidosEmAndamento, 1);
  });
});

describe("quem pode consultar o quê", () => {
  test("unidade que o dono não enxerga é recusada em todas as ferramentas", async () => {
    const contexto = await contextoDe(c.diretor.id, c.centro.id);
    const entradas: Record<string, Saida> = {
      vendas_do_periodo: { de: "2026-11-04", ate: "2026-11-04" },
      movimento_de_hoje: {},
      pedidos_em_andamento: {},
      caixas_recentes: {},
      conferir_caixa: { caixa: caixaId },
    };
    for (const f of FERRAMENTAS_DO_AGENTE) {
      await assert.rejects(
        f.rodar(contexto, { ...entradas[f.nome], unidade: "Filial de Outro" }),
        (erro) =>
          erro instanceof ErroDeFerramenta &&
          /^Não achei a unidade "Filial de Outro"/.test(erro.message),
        f.nome,
      );
    }
  });

  test("quem não tem a permissão do App recebe a recusa do próprio serviço", async () => {
    // O Caixa do cenário só tem `financeiro.ver`, na rede inteira.
    const contexto = await contextoDe(c.caixa.id, c.centro.id);
    await assert.rejects(
      rodar("vendas_do_periodo", contexto, {
        de: "2026-11-04",
        ate: "2026-11-04",
      }),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message === "Você não tem permissão para ver vendas.",
    );
    await assert.rejects(
      rodar("caixas_recentes", contexto, {}),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message ===
          "Você não tem permissão para acessar esta operação do PDV.",
    );
  });
});
