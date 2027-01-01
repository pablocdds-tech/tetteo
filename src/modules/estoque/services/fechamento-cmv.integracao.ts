import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  apurarCmvDoPeriodo,
  CALENDARIO_PADRAO,
  painelDoCmv,
  semanaDoDia,
} from "@/server/cmv";
import { db } from "@/server/db";

import {
  fechamentoDaSemana,
  fecharSemana,
  reabrirSemana,
  salvarConfiguracaoDoCmv,
} from "./fechamento-cmv";
import { transferir } from "./movimentos";

/**
 * O CMV E O FECHAMENTO, contra um banco de verdade.
 *
 * A semana de teste é a de 04 a 10 de janeiro de 2027 (segunda a domingo),
 * no calendário padrão: corte às 4h, fuso de Fortaleza. Os instantes estão
 * em UTC — 4h em Fortaleza são 7h UTC.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

const SEMANA = semanaDoDia("2027-01-06", CALENDARIO_PADRAO);
const DEPOIS = new Date("2027-01-12T15:00:00Z"); // a semana já terminou
const VIRADA_INICIAL = new Date("2027-01-04T06:00:00Z"); // 3h de segunda
const VIRADA_FINAL = new Date("2027-01-11T06:00:00Z");

async function cenario() {
  const tag = randomUUID();
  const org = await db.organizacao.create({
    data: { nome: "CMV fictício", slug: tag },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: { nome: "Dono", email: `${tag}@example.test` },
  });
  const ctx: ContextoSessao = {
    organizacao: org,
    usuario: { ...usuario, avatarUrl: null },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    permissoes: new Set(["*"]),
    ehDiretor: true,
    podeVerRedeInteira: true,
  };
  const escopo = { organizacaoId: org.id, unidadeId: unidade.id };
  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const bancada = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Bancada" },
  });
  const fornecedor = await db.fornecedor.create({
    data: { organizacaoId: org.id, nome: "Fornecedor fictício" },
  });
  const mussarela = await db.insumo.create({
    data: {
      organizacaoId: org.id,
      nome: "Mussarela",
      categoria: "Queijos",
      unidadeMedida: "KG",
      custoMedio: "30",
    },
  });
  await db.saiposVinculo.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      lojaSaiposId: Math.floor(Math.random() * 2_000_000_000),
    },
  });

  /** Uma contagem aprovada, com o custo já congelado. */
  const inventario = (
    referencia: Date,
    itens: { insumoId: string; quantidade: string | null; custo?: string }[],
    localId: string | null = null,
  ) =>
    db.contagem.create({
      data: {
        unidadeId: unidade.id,
        localId,
        referencia,
        status: "FECHADA",
        fechadaEm: referencia,
        itens: {
          create: itens.map((i) => ({
            insumoId: i.insumoId,
            quantidade: i.quantidade,
            custoUnitario: i.custo ?? "30",
          })),
        },
      },
    });

  let numero = 0;
  const nota = (recebidaEm: Date, quantidade: string, valor: string) =>
    db.notaEntrada.create({
      data: {
        unidadeId: unidade.id,
        fornecedorId: fornecedor.id,
        numero: `N${++numero}`,
        recebidaEm,
        status: "LANCADA",
        lancadaEm: recebidaEm,
        valorTotal: valor,
        itens: {
          create: {
            insumoId: mussarela.id,
            quantidadeNota: quantidade,
            quantidade,
            valorUnitario: String(Number(valor) / Number(quantidade)),
            valorTotal: valor,
          },
        },
      },
    });

  let externa = 0;
  const venda = async (
    dataTurno: string,
    totalCentavos: number,
    extra: { cancelada?: boolean; entrega?: number; desconto?: number } = {},
  ) => {
    const criada = await db.saiposVenda.create({
      data: {
        organizacaoId: org.id,
        unidadeId: unidade.id,
        vendaExternaId: `v${++externa}`,
        dataTurno,
        totalCentavos,
        cancelada: extra.cancelada ?? false,
        criadaNoSaiposEm: new Date(`${dataTurno}T20:00:00Z`),
        alteradaNoSaiposEm: new Date(`${dataTurno}T20:00:00Z`),
      },
    });
    if (extra.entrega !== undefined || extra.desconto !== undefined) {
      await db.saiposVendaComplemento.create({
        data: {
          organizacaoId: org.id,
          unidadeId: unidade.id,
          vendaId: criada.id,
          versaoSaiposEm: new Date(),
          entregaCentavos: extra.entrega ?? 0,
          descontoCentavos: extra.desconto ?? 0,
          servicoCentavos: 0,
        },
      });
    }
    return criada;
  };

  return {
    org,
    unidade,
    ctx,
    escopo,
    camara,
    bancada,
    mussarela,
    inventario,
    nota,
    venda,
  };
}

/** Uma semana completa e real: 500 + 900 − 400 = 1.000 sobre 2.500 → 40%. */
async function semanaReal(c: Awaited<ReturnType<typeof cenario>>) {
  await c.inventario(VIRADA_INICIAL, [
    { insumoId: c.mussarela.id, quantidade: "500", custo: "30" },
  ]);
  await c.nota(new Date("2027-01-06T15:00:00Z"), "900", "27000");
  await c.inventario(VIRADA_FINAL, [
    { insumoId: c.mussarela.id, quantidade: "400", custo: "30" },
  ]);
  await c.venda("2027-01-06", 7_500_000);
}

test("21 fechamento semanal: o teste matemático de ponta a ponta", async () => {
  const c = await cenario();
  await semanaReal(c);

  const f = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(f.apuracao.apuracao.tipo, "REAL");
  assert.equal(f.apuracao.apuracao.estoqueInicial, 1_500_000);
  assert.equal(f.apuracao.apuracao.comprasLiquidas, 2_700_000);
  assert.equal(f.apuracao.apuracao.estoqueFinal, 1_200_000);
  assert.equal(f.apuracao.apuracao.cmv, 3_000_000);
  assert.equal(f.apuracao.indicador.percentualBps, 4000);
  assert.equal(f.apuracao.indicador.desvioBps, 200);
  assert.equal(f.apuracao.indicador.impactoAcimaDaMeta, 150_000);
  assert.equal(f.situacao, "PRONTA");

  await fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS);
  const depois = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(depois.situacao, "FECHADA");
  assert.equal(depois.fechamento?.versao, 1);
});

test("37 reprocessar o fechamento não cria segunda versão nem segunda revisão", async () => {
  const c = await cenario();
  await semanaReal(c);

  await Promise.all([
    fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS),
    fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS),
  ]);
  await fecharSemana(c.ctx, "2027-01-08", {}, DEPOIS);

  const registros = await db.fechamentoDeCmv.findMany({
    where: { unidadeId: c.unidade.id },
    include: { revisoes: true },
  });
  assert.equal(registros.length, 1);
  assert.equal(registros[0].versao, 1);
  assert.equal(registros[0].revisoes.length, 1);
});

test("28 nota lançada depois não muda a semana fechada — aparece como diferença", async () => {
  const c = await cenario();
  await semanaReal(c);
  await fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS);

  // Dez dias depois, alguém lança uma nota que chegou naquela semana.
  await c.nota(new Date("2027-01-07T15:00:00Z"), "100", "3000");

  const painel = await painelDoCmv(c.escopo, DEPOIS);
  const semana = painel.semanaAnterior;
  assert.equal(semana.periodo.primeiroDia, SEMANA.primeiroDia);
  assert.equal(semana.fechamento.situacao, "FECHADA");
  assert.equal(semana.apuracao.cmv, 3_000_000, "o número fechado fica");
  assert.equal(
    semana.fechamento.recalculadoCentavos,
    3_300_000,
    "e o recálculo aparece ao lado",
  );
});

test("22 reabrir exige motivo, guarda o número antigo e fecha como versão nova", async () => {
  const c = await cenario();
  await semanaReal(c);
  await fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS);
  await c.nota(new Date("2027-01-07T15:00:00Z"), "100", "3000");

  await assert.rejects(reabrirSemana(c.ctx, "2027-01-06", "x"), /por que/);
  await reabrirSemana(
    c.ctx,
    "2027-01-06",
    "Nota do fornecedor lançada com atraso",
  );

  const reaberta = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(reaberta.situacao, "REABERTA");
  assert.equal(
    reaberta.apuracao.apuracao.cmv,
    3_300_000,
    "volta ao cálculo de agora",
  );

  await fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS);
  const final = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(final.situacao, "FECHADA");
  assert.equal(final.fechamento?.versao, 2);
  assert.deepEqual(
    final.revisoes.map((r) => [r.acao, r.cmv]),
    [
      ["FECHOU", 3_000_000],
      ["REABRIU", 3_000_000],
      ["FECHOU_DE_NOVO", 3_300_000],
    ],
  );
});

test("17 CMV sem inventário: estimado, e só fecha com ciência disso", async () => {
  const c = await cenario();
  await c.nota(new Date("2027-01-06T15:00:00Z"), "900", "27000");
  await c.venda("2027-01-06", 7_500_000);

  const f = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(f.apuracao.apuracao.tipo, "ESTIMADO");
  assert.equal(f.situacao, "DADOS_INCOMPLETOS");

  await assert.rejects(
    fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS),
    /estimado/,
  );
  await fecharSemana(c.ctx, "2027-01-06", { aceitarEstimado: true }, DEPOIS);

  const fechada = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(fechada.situacao, "FECHADA");
  assert.equal(
    fechada.apuracao.apuracao.tipo,
    "ESTIMADO",
    "fechada como estimada — nunca vira real",
  );
});

test("18 CMV sem receita: há valor, não há percentual, e a venda é pendência", async () => {
  const c = await cenario();
  await c.inventario(VIRADA_INICIAL, [
    { insumoId: c.mussarela.id, quantidade: "500" },
  ]);
  await c.inventario(VIRADA_FINAL, [
    { insumoId: c.mussarela.id, quantidade: "400" },
  ]);

  const f = await fechamentoDaSemana(c.ctx, "2027-01-06", DEPOIS);
  assert.equal(f.apuracao.apuracao.cmv, 300_000);
  assert.equal(f.apuracao.receita.centavos, null);
  assert.equal(f.apuracao.indicador.percentualBps, null);
  assert.equal(
    f.passos.find((p) => p.chave === "VENDAS")?.situacao,
    "PENDENTE",
  );
  await assert.rejects(fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS), /vendas/);
});

test("semana em andamento não fecha", async () => {
  const c = await cenario();
  await semanaReal(c);
  await assert.rejects(
    fecharSemana(c.ctx, "2027-01-06", {}, new Date("2027-01-07T15:00:00Z")),
    /não terminou/,
  );
});

test("36 estoque inicial diferente do final fechado da semana anterior é apontado", async () => {
  const c = await cenario();
  await semanaReal(c);
  await fecharSemana(c.ctx, "2027-01-06", {}, DEPOIS);

  // A semana seguinte começa com a MESMA contagem: bate.
  const seguinte = await fechamentoDaSemana(
    c.ctx,
    "2027-01-13",
    new Date("2027-01-20T15:00:00Z"),
  );
  const continuidade = seguinte.passos.find((p) => p.chave === "CONTINUIDADE");
  assert.equal(continuidade?.situacao, "OK");

  // Alguém descarta a contagem da virada e aprova outra, com outro número.
  await db.contagem.updateMany({
    where: { unidadeId: c.unidade.id, referencia: VIRADA_FINAL },
    data: { status: "CANCELADA", canceladaEm: new Date() },
  });
  await c.inventario(VIRADA_FINAL, [
    { insumoId: c.mussarela.id, quantidade: "350", custo: "30" },
  ]);
  const agora = await fechamentoDaSemana(
    c.ctx,
    "2027-01-13",
    new Date("2027-01-20T15:00:00Z"),
  );
  const quebra = agora.passos.find((p) => p.chave === "CONTINUIDADE");
  assert.equal(quebra?.situacao, "ATENCAO");
  assert.match(quebra?.detalhe ?? "", /1\.500,00/);
});

test("29 insumo em dois setores: contar um só não é inventário — e não vira real", async () => {
  const c = await cenario();
  for (const local of [c.camara, c.bancada]) {
    await db.posicaoEstoque.create({
      data: {
        unidadeId: c.unidade.id,
        localId: local.id,
        insumoId: c.mussarela.id,
        quantidade: "10",
      },
    });
  }
  // Nas duas viradas, só a câmara fria foi contada.
  await c.inventario(
    VIRADA_INICIAL,
    [{ insumoId: c.mussarela.id, quantidade: "30" }],
    c.camara.id,
  );
  await c.inventario(
    VIRADA_FINAL,
    [{ insumoId: c.mussarela.id, quantidade: "20" }],
    c.camara.id,
  );
  await c.venda("2027-01-06", 1_000_000);

  const parcial = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.equal(
    parcial.apuracao.tipo,
    "INDISPONIVEL",
    "sem a bancada, não há base",
  );

  // Contada também a bancada, o inventário é a soma dos dois lugares.
  await c.inventario(
    VIRADA_INICIAL,
    [{ insumoId: c.mussarela.id, quantidade: "8" }],
    c.bancada.id,
  );
  await c.inventario(
    VIRADA_FINAL,
    [{ insumoId: c.mussarela.id, quantidade: "4" }],
    c.bancada.id,
  );

  const completa = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.equal(completa.apuracao.tipo, "REAL");
  assert.equal(completa.inventarioInicial.totalCentavos, 38 * 3000);
  assert.equal(completa.inventarioFinal.totalCentavos, 24 * 3000);
  assert.equal(completa.apuracao.cmv, 14 * 3000);
});

test("20 transferência interna não é compra nem consumo", async () => {
  const c = await cenario();
  await db.posicaoEstoque.create({
    data: {
      unidadeId: c.unidade.id,
      localId: c.camara.id,
      insumoId: c.mussarela.id,
      quantidade: "30",
    },
  });
  await c.inventario(VIRADA_INICIAL, [
    { insumoId: c.mussarela.id, quantidade: "30" },
  ]);
  await transferir(c.ctx, {
    insumoId: c.mussarela.id,
    localId: c.camara.id,
    localDestinoId: c.bancada.id,
    quantidade: 8,
    motivo: null,
  });
  await db.movimentoEstoque.updateMany({
    where: { unidadeId: c.unidade.id, tipo: "TRANSFERENCIA" },
    data: { ocorridoEm: new Date("2027-01-06T15:00:00Z") },
  });
  await c.inventario(VIRADA_FINAL, [
    { insumoId: c.mussarela.id, quantidade: "30" },
  ]);

  const a = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.equal(a.apuracao.compras, 0);
  assert.equal(a.apuracao.cmv, 0, "mudar de prateleira não custa nada");
});

test("38 receita: cancelada fica de fora, entrega sai, desconto já vem abatido", async () => {
  const c = await cenario();
  await c.venda("2027-01-05", 10_000, { entrega: 1000, desconto: 500 });
  await c.venda("2027-01-05", 8000);
  await c.venda("2027-01-05", 50_000, { cancelada: true });
  // Fora da semana: domingo anterior.
  await c.venda("2027-01-03", 99_000);

  const a = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.equal(a.receita.vendas, 2);
  assert.equal(a.receita.canceladas, 1);
  assert.equal(
    a.receita.centavos,
    9000 + 8000,
    "10.000 − 1.000 de entrega, mais 8.000",
  );
  assert.equal(a.receita.descontos, 500);
  assert.equal(a.receita.semDetalhe, 1);

  // Mudando a base para o total da venda, a entrega volta a contar.
  await salvarConfiguracaoDoCmv(c.ctx, {
    metaBps: 3500,
    diaInicialDaSemana: 1,
    horaDeCorte: "04:00",
    fuso: "America/Fortaleza",
    categoriasForaDoCmv: [],
    categoriasDeEmbalagem: [],
    embalagensNoCmv: true,
    consumoInternoNoCmv: true,
    doacoesNoCmv: true,
    baseDeReceita: "TOTAL",
    origemDaReceita: "AMBOS",
    janelaDoInventarioHoras: 12,
  });
  const total = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.equal(total.receita.centavos, 18_000);
  assert.equal(
    total.indicador.metaBps,
    3500,
    "a meta gravada vale — o padrão de 38% não a sobrescreve",
  );
});

test("a nota do dia da virada entra na semana em que chegou", async () => {
  const c = await cenario();
  // Nota com data pura, como o formulário grava: meia-noite local do servidor.
  await c.nota(new Date(2027, 0, 4), "10", "300"); // segunda, 04/01
  await c.nota(new Date(2027, 0, 3), "10", "700"); // domingo, 03/01
  await c.venda("2027-01-05", 100_000);

  const a = await apurarCmvDoPeriodo(c.escopo, SEMANA);
  assert.deepEqual(
    a.notas.map((n) => n.centavos),
    [30_000],
    "só a de segunda — e ela não cai na semana anterior por ser 'antes das 4h'",
  );
});
