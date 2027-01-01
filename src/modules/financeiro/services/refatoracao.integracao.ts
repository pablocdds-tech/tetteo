import { strict as assert } from "node:assert";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";

import { db } from "@/server/db";
import type { ContextoSessao } from "@/core/sessao/nucleo";

import { diaNoFuso, inicioNoFuso } from "../schemas/bancos";
import { somarDias } from "../schemas/visao-geral";
import { listarNotasDeEntrada, rastrearCompra } from "./compras";
import { consultarDre } from "./dre";
import {
  baixarIntegrado,
  consultarFinanceiro,
  detalheFinanceiro,
  salvarLancamentoIntegrado,
  salvarPessoaIntegrada,
  salvarPlanoIntegrado,
} from "./integrado";
import { grupoDeParcelas, salvarLancamentoParcelado } from "./parcelas";
import { consultarVisaoGeral } from "./visao-geral";

/**
 * Visão geral, parcelas, nota → conta a pagar e DRE, contra o banco de teste.
 * Cada teste cria a própria organização: nada depende de ordem.
 */

after(() => db.$disconnect());

const FUSO = "America/Fortaleza";

async function fixture() {
  const sufixo = randomUUID();
  const org = await db.organizacao.create({
    data: { nome: "Refatoração teste", slug: `ref-${sufixo}` },
  });
  const unidade = await db.unidade.create({
    data: {
      nome: "Loja teste",
      codigo: sufixo,
      organizacaoId: org.id,
      fusoHorario: FUSO,
    },
  });
  const usuario = await db.usuario.create({
    data: { nome: "Diretora teste", email: `${sufixo}@example.test` },
  });
  const ctx: ContextoSessao = {
    organizacao: org,
    usuario: { ...usuario, avatarUrl: null },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    podeVerRedeInteira: true,
    permissoes: new Set(["*"]),
    ehDiretor: true,
  };
  const operador: ContextoSessao = {
    ...ctx,
    ehDiretor: false,
    permissoes: new Set([
      "financeiro.ver",
      "financeiro.lancar",
      "financeiro.quitar",
    ]),
  };
  const empresa = await db.empresaFinanceira.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      nome: "Pizzaria",
      razaoSocial: "Pizzaria LTDA",
      cnpj: "11222333000181",
      regime: "SIMPLES",
    },
  });
  const outraEmpresa = await db.empresaFinanceira.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      nome: "Delivery",
      razaoSocial: "Delivery LTDA",
      cnpj: "44555666000190",
      regime: "SIMPLES",
    },
  });
  const conta = await db.contaFinanceira.create({
    data: {
      unidadeId: unidade.id,
      empresaId: empresa.id,
      nome: "Inter",
      saldoInicial: "1000.00",
    },
  });
  const plano = async (
    nome: string,
    tipo: "DESPESA" | "RECEITA",
    grupoDre: string | null,
  ) => {
    const p = await salvarPlanoIntegrado(ctx, {
      nome: `${nome} ${sufixo.slice(0, 8)}`,
      codigo: `${nome}-${sufixo.slice(0, 8)}`,
      tipo,
      entraDre: true,
    });
    // O grupo do resultado é cadastro do plano; aqui entra direto no banco.
    if (grupoDre)
      await db.categoriaFinanceira.update({
        where: { id: p.id },
        data: { grupoDre: grupoDre as never },
      });
    return p;
  };
  const mercadoria = await plano("Mercadoria", "DESPESA", "MERCADORIA");
  const pessoa = await salvarPessoaIntegrada(ctx, {
    nome: "Laticínios Serra",
    tipoDocumento: "cnpj",
    documento: "07526557000100",
    categoriaId: mercadoria.id,
    prazoDias: 14,
  });
  const base = (extra: Record<string, unknown> = {}) => ({
    empresaId: empresa.id,
    pessoaId: pessoa.id,
    categoriaId: mercadoria.id,
    direcao: "PAGAR",
    descricao: "Compra de queijo",
    valor: "3400.00",
    vencimento: "2027-02-10",
    competencia: "2027-01-20",
    tipoPagamento: "BOLETO",
    historico: "Pagamento",
    ...extra,
  });
  const nota = async (valor = "1200.00", numero = "123") => {
    const fornecedor = await db.fornecedor.create({
      data: {
        organizacaoId: org.id,
        nome: "Laticínios Serra",
        documento: "07.526.557/0001-00",
      },
    });
    return db.notaEntrada.create({
      data: {
        unidadeId: unidade.id,
        fornecedorId: fornecedor.id,
        numero,
        recebidaEm: new Date("2027-01-20T00:00:00Z"),
        status: "LANCADA",
        lancadaEm: new Date("2027-01-20T15:00:00Z"),
        valorTotal: valor,
        registradaPorId: usuario.id,
      },
    });
  };
  return {
    ctx,
    operador,
    org,
    unidade,
    empresa,
    outraEmpresa,
    conta,
    mercadoria,
    pessoa,
    plano,
    base,
    nota,
  };
}

// --- PARCELAS ---------------------------------------------------------------

test("compra de R$ 3.400 em 2× cria duas contas de R$ 1.700 no mesmo grupo e competência", async () => {
  const f = await fixture();
  const r = await salvarLancamentoParcelado(f.ctx, {
    ...f.base({ vezes: 2 }),
    chave: randomUUID(),
  });
  assert.equal(r.ids.length, 2);
  const linhas = await db.lancamento.findMany({
    where: { id: { in: r.ids } },
    orderBy: { parcela: "asc" },
  });
  assert.deepEqual(
    linhas.map((l) => [String(l.valor), l.parcela, l.totalParcelas]),
    [
      ["1700", 1, 2],
      ["1700", 2, 2],
    ],
  );
  assert.deepEqual(
    linhas.map((l) => l.vencimento.toISOString().slice(0, 10)),
    ["2027-02-10", "2027-03-10"],
  );
  // A despesa é uma só: a competência de todas é a da compra.
  assert.deepEqual(
    linhas.map((l) => l.competencia?.toISOString().slice(0, 10)),
    ["2027-01-20", "2027-01-20"],
  );
  assert.ok(linhas[0].grupoParcelas);
  assert.equal(linhas[0].grupoParcelas, linhas[1].grupoParcelas);
  assert.equal(
    await db.auditoria.count({
      where: { entidade: "Lancamento", entidadeId: { in: r.ids } },
    }),
    2,
  );
});

test("R$ 100 em 3× grava 33,34 + 33,33 + 33,33", async () => {
  const f = await fixture();
  const r = await salvarLancamentoParcelado(f.ctx, {
    ...f.base({ valor: "100,00", vezes: 3 }),
    chave: randomUUID(),
  });
  const linhas = await db.lancamento.findMany({
    where: { id: { in: r.ids } },
    orderBy: { parcela: "asc" },
  });
  assert.deepEqual(
    linhas.map((l) => l.valor.toFixed(2)),
    ["33.34", "33.33", "33.33"],
  );
});

test("requisição repetida (inclusive simultânea) não cria o grupo de novo", async () => {
  const f = await fixture();
  const entrada = { ...f.base({ vezes: 3 }), chave: randomUUID() };
  const [a, b] = await Promise.all([
    salvarLancamentoParcelado(f.ctx, entrada),
    salvarLancamentoParcelado(f.ctx, entrada),
  ]);
  const c = await salvarLancamentoParcelado(f.ctx, entrada);
  assert.deepEqual([...a.ids].sort(), [...b.ids].sort());
  assert.deepEqual([...a.ids].sort(), [...c.ids].sort());
  assert.equal(c.repetida, true);
  assert.equal(
    await db.lancamento.count({ where: { unidadeId: f.unidade.id } }),
    3,
  );
  // A mesma chave com outros dados é recusada, não reaproveitada.
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, { ...entrada, valor: "999.00" }),
    /chave já foi usada/,
  );
  // E a chave de um lançamento único não vira grupo.
  const unica = randomUUID();
  await salvarLancamentoIntegrado(f.ctx, { ...f.base(), chave: unica });
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, { ...f.base({ vezes: 2 }), chave: unica }),
    /chave já foi usada/,
  );
});

test("as validações do lançamento único valem para o parcelado", async () => {
  const f = await fixture();
  const receita = await f.plano("Vendas", "RECEITA", "RECEITA");
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, {
      ...f.base({ vezes: 2, categoriaId: receita.id }),
      chave: randomUUID(),
    }),
    /plano compatível/,
  );
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, {
      ...f.base({ vezes: 2, empresaId: "nao-existe" }),
      chave: randomUUID(),
    }),
    /Empresa não encontrada/,
  );
  await assert.rejects(
    salvarLancamentoParcelado(f.operador, {
      ...f.base({ vezes: 2, restritoMaster: true }),
      chave: randomUUID(),
    }),
    /diretor/,
  );
  await assert.rejects(
    salvarLancamentoParcelado(
      { ...f.operador, permissoes: new Set(["financeiro.ver"]) },
      { ...f.base({ vezes: 2 }), chave: randomUUID() },
    ),
  );
  assert.equal(
    await db.lancamento.count({ where: { unidadeId: f.unidade.id } }),
    0,
  );
});

test("nota de R$ 1.200 em 2× de R$ 600: baixa de R$ 250 na primeira deixa R$ 350 + R$ 600 = R$ 950", async () => {
  const f = await fixture();
  const nota = await f.nota();
  const r = await salvarLancamentoParcelado(f.ctx, {
    ...f.base({
      valor: "1200.00",
      vezes: 2,
      notaEntradaId: nota.id,
      numeroNotaFiscal: "123",
      composeDre: false,
    }),
    chave: randomUUID(),
  });
  await baixarIntegrado(f.ctx, {
    lancamentoId: r.ids[0],
    contaId: f.conta.id,
    valor: "250.00",
    dataPagamento: "2027-02-10",
    tipoPagamento: "PIX",
    chave: randomUUID(),
  });
  const primeira = await detalheFinanceiro(f.ctx, r.ids[0]);
  const segunda = await detalheFinanceiro(f.ctx, r.ids[1]);
  assert.equal(primeira.status, "ABERTO");
  assert.equal(primeira.saldo, "350.00");
  assert.equal(segunda.saldo, "600.00");
  const grupo = await grupoDeParcelas(f.ctx, r.ids[1]);
  assert.ok(grupo);
  assert.equal(grupo.resumo.totalCentavos, 120000);
  assert.equal(grupo.resumo.pagoCentavos, 25000);
  assert.equal(grupo.resumo.abertoCentavos, 95000);
  assert.equal(grupo.resumo.proxima?.id, r.ids[0]);
  assert.equal(grupo.resumo.proxima?.centavos, 35000);
  assert.equal(grupo.notaEntradaId, nota.id);
  // Lançamento avulso não tem grupo.
  const avulso = await salvarLancamentoIntegrado(f.ctx, {
    ...f.base(),
    chave: randomUUID(),
  });
  assert.equal(await grupoDeParcelas(f.ctx, avulso.id), null);
});

// --- NOTA → CONTA A PAGAR ---------------------------------------------------

test("a mesma nota não vira duas contas: confirmar duas vezes, em paralelo ou com outra chave", async () => {
  const f = await fixture();
  const nota = await f.nota();
  const entrada = {
    ...f.base({ valor: "1200.00", vezes: 2, notaEntradaId: nota.id }),
    chave: randomUUID(),
  };
  const [a, b] = await Promise.all([
    salvarLancamentoParcelado(f.ctx, entrada),
    salvarLancamentoParcelado(f.ctx, entrada),
  ]);
  assert.deepEqual([...a.ids].sort(), [...b.ids].sort());
  // Outra aba, outra chave: o vínculo único recusa.
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, { ...entrada, chave: randomUUID() }),
    /já tem conta a pagar/,
  );
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, {
      ...entrada,
      vezes: 1,
      chave: randomUUID(),
    }),
    /já tem conta a pagar/,
  );
  const contas = await db.lancamento.findMany({
    where: { unidadeId: f.unidade.id },
    orderBy: { parcela: "asc" },
  });
  assert.equal(contas.length, 2);
  // Só a primeira parcela carrega o vínculo; a segunda, o mesmo grupo.
  assert.deepEqual(
    contas.map((c) => c.notaEntradaId),
    [nota.id, null],
  );
  assert.equal(contas[0].grupoParcelas, contas[1].grupoParcelas);
  assert.equal(contas[0].fornecedorId, nota.fornecedorId);
});

test("nota de outra unidade, em rascunho ou a receber não gera conta", async () => {
  const f = await fixture();
  const g = await fixture();
  const alheia = await g.nota();
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, {
      ...f.base({ vezes: 1, notaEntradaId: alheia.id }),
      chave: randomUUID(),
    }),
    /Nota não encontrada/,
  );
  const rascunho = await f.nota("500.00", "999");
  await db.notaEntrada.update({
    where: { id: rascunho.id },
    data: { status: "RASCUNHO" },
  });
  await assert.rejects(
    salvarLancamentoParcelado(f.ctx, {
      ...f.base({ vezes: 1, notaEntradaId: rascunho.id }),
      chave: randomUUID(),
    }),
    /Nota não encontrada/,
  );
  assert.equal(
    await db.lancamento.count({ where: { unidadeId: f.unidade.id } }),
    0,
  );
});

test("lista de notas: sem conta → aberta → parcial → paga, com a sugestão pelo prazo da pessoa", async () => {
  const f = await fixture();
  const nota = await f.nota();
  let lista = await listarNotasDeEntrada(f.ctx);
  assert.equal(lista.notas.length, 1);
  assert.equal(lista.notas[0].situacao, "SEM_CONTA");
  assert.equal(lista.notas[0].valorCentavos, 120000);
  // Fornecedor casado com a pessoa financeira pelo documento; prazo de 14 dias.
  assert.equal(lista.notas[0].sugestao.pessoaId, f.pessoa.id);
  assert.equal(lista.notas[0].sugestao.categoriaId, f.mercadoria.id);
  assert.equal(lista.notas[0].sugestao.vencimento, "2027-02-03");
  assert.equal(lista.notas[0].recebidaEm, "2027-01-20");

  const r = await salvarLancamentoParcelado(f.ctx, {
    ...f.base({ valor: "1200.00", vezes: 2, notaEntradaId: nota.id }),
    chave: randomUUID(),
  });
  lista = await listarNotasDeEntrada(f.ctx);
  assert.equal(lista.notas[0].situacao, "ABERTA");
  assert.equal(lista.notas[0].resumo?.abertoCentavos, 120000);

  const baixa = (lancamentoId: string, valor: string) =>
    baixarIntegrado(f.ctx, {
      lancamentoId,
      contaId: f.conta.id,
      valor,
      dataPagamento: "2027-02-10",
      tipoPagamento: "PIX",
      chave: randomUUID(),
    });
  await baixa(r.ids[0], "250.00");
  lista = await listarNotasDeEntrada(f.ctx);
  assert.equal(lista.notas[0].situacao, "PARCIAL");
  assert.equal(lista.notas[0].resumo?.abertoCentavos, 95000);

  await baixa(r.ids[0], "350.00");
  await baixa(r.ids[1], "600.00");
  lista = await listarNotasDeEntrada(f.ctx);
  assert.equal(lista.notas[0].situacao, "PAGA");

  const rastreio = await rastrearCompra(f.ctx, nota.id);
  assert.ok(rastreio);
  assert.equal(rastreio.situacao, "PAGA");
  assert.equal(rastreio.contas.length, 2);
  assert.equal(rastreio.baixas.length, 3);
  assert.deepEqual(
    rastreio.baixas.map((b) => [b.parcela, b.centavos, b.conta]),
    [
      [1, 25000, "Inter"],
      [1, 35000, "Inter"],
      [2, 60000, "Inter"],
    ],
  );
  assert.equal(rastreio.nota.registradaPor, "Diretora teste");
  assert.ok(rastreio.historico.some((h) => /Baixa da parcela 2/.test(h.texto)));
  // Outra unidade não enxerga a nota.
  const g = await fixture();
  assert.equal(await rastrearCompra(g.ctx, nota.id), null);
  assert.equal((await listarNotasDeEntrada(g.ctx)).notas.length, 0);
});

test("conta restrita de uma nota não vaza valores para o operador", async () => {
  const f = await fixture();
  const nota = await f.nota();
  await salvarLancamentoParcelado(f.ctx, {
    ...f.base({
      valor: "1200.00",
      vezes: 2,
      notaEntradaId: nota.id,
      restritoMaster: true,
    }),
    chave: randomUUID(),
  });
  const lista = await listarNotasDeEntrada(f.operador);
  assert.equal(lista.notas[0].situacao, "RESTRITA");
  assert.equal(lista.notas[0].resumo, null);
  assert.equal(lista.notas[0].primeiraContaId, null);
  const rastreio = await rastrearCompra(f.operador, nota.id);
  assert.equal(rastreio?.contas.length, 0);
  assert.equal(rastreio?.baixas.length, 0);
});

// --- VISÃO GERAL ------------------------------------------------------------

test("visão geral: faixas, saldo e projeção; cada total bate com a lista que o link abre", async () => {
  const f = await fixture();
  const hoje = diaNoFuso(new Date(), FUSO);
  const lancar = (extra: Record<string, unknown>) =>
    salvarLancamentoIntegrado(f.ctx, { ...f.base(extra), chave: randomUUID() });
  const receita = await f.plano("Vendas", "RECEITA", "RECEITA");
  await lancar({ valor: "100.00", vencimento: somarDias(hoje, -3) });
  await lancar({ valor: "200.00", vencimento: hoje });
  await lancar({ valor: "300.00", vencimento: somarDias(hoje, 1) });
  await lancar({ valor: "400.00", vencimento: somarDias(hoje, 7) });
  await lancar({ valor: "500.00", vencimento: somarDias(hoje, 8) });
  await lancar({ valor: "600.00", vencimento: somarDias(hoje, 31) });
  await lancar({
    valor: "900.00",
    vencimento: somarDias(hoje, 2),
    direcao: "RECEBER",
    categoriaId: receita.id,
  });
  // Parcial: R$ 200 de hoje com baixa de R$ 50 → conta R$ 150.
  const parcial = await db.lancamento.findFirstOrThrow({
    where: { unidadeId: f.unidade.id, valor: "200.00" },
  });
  await baixarIntegrado(f.ctx, {
    lancamentoId: parcial.id,
    contaId: f.conta.id,
    valor: "50.00",
    dataPagamento: hoje,
    tipoPagamento: "PIX",
    chave: randomUUID(),
  });
  // Legado: instante local. 00:00 de hoje e 23:30 de hoje NA LOJA são hoje.
  const legado = (instante: Date, valor: string) =>
    db.lancamento.create({
      data: {
        unidadeId: f.unidade.id,
        direcao: "PAGAR",
        descricao: "Legado com hora",
        valor,
        vencimento: instante,
      },
    });
  await legado(inicioNoFuso(hoje, FUSO), "10.00");
  await legado(
    new Date(inicioNoFuso(somarDias(hoje, 1), FUSO).getTime() - 30 * 60000),
    "20.00",
  );

  const v = await consultarVisaoGeral(f.ctx);
  assert.equal(v.hoje, hoje);
  assert.equal(v.visao.pagar.vencido.centavos, 10000);
  assert.equal(v.visao.pagar.hoje.centavos, 15000 + 1000 + 2000);
  assert.equal(v.visao.pagar.seteDias.centavos, 70000);
  assert.equal(v.visao.pagar.trintaDias.centavos, 120000);
  assert.equal(v.visao.receber.seteDias.centavos, 90000);
  // Saldo: 1.000 inicial − 50 da baixa; igual ao da tela de contas.
  assert.equal(v.saldo.centavos, 95000);
  const base = await consultarFinanceiro(f.ctx);
  assert.equal(base.contas.find((c) => c.id === f.conta.id)?.saldo, "950.00");
  // Dia 0: 950 − 100 (vencido) − 180 (hoje) = 670.
  assert.equal(v.visao.projecao.dias[0].saldo, 67000);
  assert.equal(v.pendencias.semEmpresa, 2);
  assert.equal(v.pendencias.semCategoria, 2);
  assert.equal(v.pendencias.vencidas, 1);

  // Cada total é a soma da lista filtrada pelo mesmo recorte.
  const soma = async (filtro: Record<string, string>) => {
    const d = await consultarFinanceiro(f.ctx, filtro);
    return d.lancamentos.reduce(
      (s, l) => s + Math.round(Number(l.saldo) * 100),
      0,
    );
  };
  assert.equal(await soma({ recorte: "vencidos", direcao: "PAGAR" }), 10000);
  assert.equal(await soma({ recorte: "hoje", direcao: "PAGAR" }), 18000);
  assert.equal(await soma({ recorte: "7dias", direcao: "PAGAR" }), 70000);
  assert.equal(await soma({ recorte: "30dias", direcao: "PAGAR" }), 120000);
  assert.equal(await soma({ recorte: "7dias", direcao: "RECEBER" }), 90000);
  assert.equal(
    (await consultarFinanceiro(f.ctx, { pendencia: "sem-empresa" })).total,
    2,
  );
  assert.equal(
    (await consultarFinanceiro(f.ctx, { pendencia: "sem-categoria" })).total,
    2,
  );
  // Os totais dos filtros rápidos são os mesmos da visão geral.
  assert.deepEqual(base.recortes.pagar, v.visao.pagar);
  // Sem filtro novo, a consulta continua trazendo tudo.
  assert.equal(base.total, 9);
});

test("visão geral por empresa recorta títulos e contas; operador não vê saldo", async () => {
  const f = await fixture();
  const hoje = diaNoFuso(new Date(), FUSO);
  await salvarLancamentoIntegrado(f.ctx, {
    ...f.base({ valor: "100.00", vencimento: hoje }),
    chave: randomUUID(),
  });
  await salvarLancamentoIntegrado(f.ctx, {
    ...f.base({
      valor: "70.00",
      vencimento: hoje,
      empresaId: f.outraEmpresa.id,
    }),
    chave: randomUUID(),
  });
  const consolidado = await consultarVisaoGeral(f.ctx);
  assert.equal(consolidado.visao.pagar.hoje.centavos, 17000);
  assert.equal(consolidado.saldo.centavos, 100000);
  const delivery = await consultarVisaoGeral(f.ctx, {
    empresaId: f.outraEmpresa.id,
  });
  assert.equal(delivery.visao.pagar.hoje.centavos, 7000);
  // A outra empresa não tem conta: saldo desconhecido, nunca zero.
  assert.equal(delivery.saldo.centavos, null);
  assert.equal(delivery.saldo.falta, "sem-conta");
  assert.equal(delivery.visao.projecao.dias[0].saldo, null);
  // Empresa desconhecida cai no consolidado.
  assert.equal(
    (await consultarVisaoGeral(f.ctx, { empresaId: "x" })).empresaId,
    "",
  );
  const operador = await consultarVisaoGeral(f.operador);
  assert.equal(operador.saldo.centavos, null);
  assert.equal(operador.saldo.falta, "restrito");
  assert.equal(operador.saldo.contas, null);
  assert.equal(operador.visao.pagar.hoje.centavos, 17000);
  // Restrito não entra na conta de quem não é diretor.
  await salvarLancamentoIntegrado(f.ctx, {
    ...f.base({ valor: "999.00", vencimento: hoje, restritoMaster: true }),
    chave: randomUUID(),
  });
  assert.equal(
    (await consultarVisaoGeral(f.operador)).visao.pagar.hoje.centavos,
    17000,
  );
  await assert.rejects(
    consultarVisaoGeral({ ...f.operador, permissoes: new Set() }),
  );
});

// --- DRE --------------------------------------------------------------------

test("DRE por competência: cascata sem CMV não inventa lucro; compras ficam à parte", async () => {
  const f = await fixture();
  const receita = await f.plano("Vendas", "RECEITA", "RECEITA");
  const taxa = await f.plano("Taxa", "DESPESA", "DEDUCAO");
  const folha = await f.plano("Folha", "DESPESA", "PESSOAL");
  const semGrupo = await f.plano("Diversos", "DESPESA", null);
  const lancar = (extra: Record<string, unknown>) =>
    salvarLancamentoIntegrado(f.ctx, { ...f.base(extra), chave: randomUUID() });
  await lancar({
    direcao: "RECEBER",
    categoriaId: receita.id,
    valor: "10000.00",
    competencia: "2027-01-15",
  });
  await lancar({
    categoriaId: taxa.id,
    valor: "500.00",
    competencia: "2027-01-31",
  });
  await lancar({
    categoriaId: folha.id,
    valor: "3000.00",
    competencia: "2027-01-05",
  });
  await lancar({
    categoriaId: semGrupo.id,
    valor: "40.00",
    competencia: "2027-01-06",
  });
  // Mercadoria: comprada em janeiro, parcelada para fevereiro e março.
  await salvarLancamentoParcelado(f.ctx, {
    ...f.base({ valor: "3400.00", vezes: 2, competencia: "2027-01-20" }),
    chave: randomUUID(),
  });
  // Fora do período e fora do resultado.
  await lancar({
    categoriaId: folha.id,
    valor: "2800.00",
    competencia: "2026-12-05",
  });
  await lancar({
    categoriaId: folha.id,
    valor: "777.00",
    competencia: "2027-01-07",
    composeDre: false,
  });

  const d = await consultarDre(f.ctx, { de: "2027-01-01", ate: "2027-01-31" });
  assert.equal(d.atual.receitaBruta, 10000);
  assert.equal(d.atual.deducoes, 500);
  assert.equal(d.atual.receitaLiquida, 9500);
  assert.equal(d.atual.totalDespesas, 3000);
  // A compra inteira pertence a janeiro, mesmo vencendo depois — e fica fora
  // do resultado: quem responde pelo custo é o CMV.
  assert.equal(d.atual.comprasIgnoradas, 3400);
  assert.equal(d.atual.semClassificacao, 40);
  assert.equal(d.anterior.totalDespesas, 2800);
  assert.deepEqual(d.periodo, { de: "2027-01-01", ate: "2027-01-31" });
  assert.deepEqual(d.periodoAnterior, { de: "2026-12-01", ate: "2026-12-31" });
  await assert.rejects(consultarDre(f.operador, {}));

  // O link de cada linha abre os lançamentos que a formam.
  const lista = await consultarFinanceiro(f.ctx, {
    baseData: "competencia",
    de: "2027-01-01",
    ate: "2027-01-31",
    grupoDre: "PESSOAL",
    dre: "1",
  });
  assert.equal(lista.total, 1);
  assert.equal(lista.lancamentos[0].valor, "3000");
});
