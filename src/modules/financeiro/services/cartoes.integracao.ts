import { strict as assert } from "node:assert";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";

import { db } from "@/server/db";
import type { ContextoSessao } from "@/core/sessao/nucleo";

import { diaNoFuso } from "../schemas/bancos";
import { faturaDaCompra } from "../schemas/cartoes";
import { somarDias } from "../schemas/visao-geral";
import { consultarMargemPorCanal, salvarTaxaDeCanal } from "./canais";
import {
  cancelarCompraNoCartao,
  classificarNoCartao,
  consultarCartao,
  lancarCompraNoCartao,
  listarCartoes,
  pagarFatura,
  salvarCartao,
} from "./cartoes";
import { consultarDre } from "./dre";
import {
  baixarIntegrado,
  cancelarIntegrado,
  salvarLancamentoIntegrado,
  salvarPlanoIntegrado,
} from "./integrado";
import {
  cancelarGrupoDeParcelas,
  grupoDeParcelas,
  salvarLancamentoParcelado,
} from "./parcelas";
import { consultarVisaoGeral } from "./visao-geral";

/**
 * Cartões e faturas, cancelamento do grupo de parcelas e margem por canal,
 * contra o banco de teste. Cada teste cria a própria organização.
 */

after(() => db.$disconnect());

const FUSO = "America/Fortaleza";

async function fixture() {
  const sufixo = randomUUID();
  const org = await db.organizacao.create({
    data: { nome: "Cartões teste", slug: `car-${sufixo}` },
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
  const conta = await db.contaFinanceira.create({
    data: {
      unidadeId: unidade.id,
      empresaId: empresa.id,
      nome: "Inter",
      saldoInicial: "5000.00",
    },
  });
  const plano = async (nome: string, grupoDre: string | null) => {
    const p = await salvarPlanoIntegrado(ctx, {
      nome: `${nome} ${sufixo.slice(0, 8)}`,
      codigo: `${nome}-${sufixo.slice(0, 8)}`,
      tipo: "DESPESA",
      entraDre: true,
    });
    if (grupoDre)
      await db.categoriaFinanceira.update({
        where: { id: p.id },
        data: { grupoDre: grupoDre as never },
      });
    return p;
  };
  const operacional = await plano("Manutenção", "OPERACIONAL");
  const hoje = diaNoFuso(new Date(), FUSO);
  /**
   * Um cartão que fecha HOJE e vence daqui a 5 dias: a compra de hoje entra
   * na fatura que vence em hoje + 5, e a parcela seguinte só um mês depois.
   */
  const cartao = async (extra: Record<string, unknown> = {}) =>
    salvarCartao(ctx, {
      chave: randomUUID(),
      nome: `Cartão ${randomUUID().slice(0, 6)}`,
      empresaId: empresa.id,
      contaId: conta.id,
      diaFechamento: Number(hoje.slice(8)),
      diaVencimento: Number(somarDias(hoje, 5).slice(8)),
      limite: "",
      ...extra,
    });
  const compra = (cartaoId: string, extra: Record<string, unknown> = {}) => ({
    chave: randomUUID(),
    cartaoId,
    descricao: "Conserto do forno",
    valor: "300.00",
    vezes: 3,
    data: hoje,
    categoriaId: operacional.id,
    ...extra,
  });
  const faturas = (cartaoId: string) =>
    db.faturaDeCartao.findMany({
      where: { cartaoId },
      orderBy: { vencimento: "asc" },
      include: { lancamento: true, parcelas: true },
    });
  return {
    ctx,
    org,
    unidade,
    usuario,
    empresa,
    conta,
    plano,
    operacional,
    hoje,
    cartao,
    compra,
    faturas,
  };
}

const mesDe = (dia: string) => ({
  de: `${dia.slice(0, 7)}-01`,
  ate: dia,
});

// --- CARTÃO -----------------------------------------------------------------

test("cadastro do cartão: duplo clique cria um só; conta de outra empresa e dia inválido são recusados", async () => {
  const f = await fixture();
  const chave = randomUUID();
  const dados = {
    chave,
    nome: "Nubank PJ",
    empresaId: f.empresa.id,
    contaId: f.conta.id,
    diaFechamento: 25,
    diaVencimento: 5,
    limite: "8.000,00",
  };
  const [a, b] = await Promise.all([
    salvarCartao(f.ctx, dados),
    salvarCartao(f.ctx, dados),
  ]);
  assert.equal(a.id, b.id);
  assert.equal(
    await db.cartaoDeCredito.count({ where: { unidadeId: f.unidade.id } }),
    1,
  );
  const salvo = await db.cartaoDeCredito.findUniqueOrThrow({
    where: { id: a.id },
  });
  assert.equal(salvo.limiteCentavos, 800_000);

  await assert.rejects(
    salvarCartao(f.ctx, { ...dados, chave: randomUUID(), nome: "nubank pj" }),
    /Já existe um cartão com este nome/,
  );
  const outra = await db.empresaFinanceira.create({
    data: {
      organizacaoId: f.org.id,
      unidadeId: f.unidade.id,
      nome: "Delivery",
      razaoSocial: "Delivery LTDA",
      cnpj: "44555666000190",
      regime: "SIMPLES",
    },
  });
  await assert.rejects(
    salvarCartao(f.ctx, {
      ...dados,
      chave: randomUUID(),
      nome: "Outro",
      empresaId: outra.id,
    }),
    /conta ativa da mesma empresa/,
  );
  await assert.rejects(
    salvarCartao(f.ctx, {
      ...dados,
      chave: randomUUID(),
      nome: "Outro",
      diaFechamento: 32,
    }),
    /1 a 31/,
  );
  // Edição com versão velha é recusada; com a certa, muda.
  await salvarCartao(f.ctx, {
    ...dados,
    id: a.id,
    versao: 0,
    diaVencimento: 7,
  });
  await assert.rejects(
    salvarCartao(f.ctx, { ...dados, id: a.id, versao: 0, diaVencimento: 9 }),
    /mudou em outra tela/,
  );
});

test("sem permissão de lançar não cadastra cartão nem compra; sem quitar não paga fatura", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  await lancarCompraNoCartao(f.ctx, f.compra(id, { vezes: 1 }));
  const [fatura] = await f.faturas(id);
  const soVer: ContextoSessao = {
    ...f.ctx,
    ehDiretor: false,
    permissoes: new Set(["financeiro.ver"]),
  };
  await assert.rejects(
    salvarCartao(soVer, {
      chave: randomUUID(),
      nome: "Sem permissão",
      empresaId: f.empresa.id,
      contaId: f.conta.id,
      diaFechamento: 10,
      diaVencimento: 20,
    }),
  );
  await assert.rejects(lancarCompraNoCartao(soVer, f.compra(id)));
  const lanca: ContextoSessao = {
    ...soVer,
    permissoes: new Set(["financeiro.ver", "financeiro.lancar"]),
  };
  await assert.rejects(
    pagarFatura(lanca, {
      chave: randomUUID(),
      faturaId: fatura.id,
      contaId: f.conta.id,
      valor: "300.00",
      dataPagamento: f.hoje,
    }),
  );
  // Quem só vê enxerga os cartões.
  assert.equal((await listarCartoes(soVer)).cartoes.length >= 1, true);
});

// --- COMPRA E FATURAS -------------------------------------------------------

test("compra de R$ 300 em 3× cai em três faturas seguidas; cada fatura é UM lançamento fora do resultado", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const r = await lancarCompraNoCartao(f.ctx, f.compra(id));
  assert.equal(r.faturas.length, 3);
  const faturas = await f.faturas(id);
  assert.equal(faturas.length, 3);
  const cartao = await db.cartaoDeCredito.findUniqueOrThrow({ where: { id } });
  const primeira = faturaDaCompra(
    f.hoje,
    cartao.diaFechamento,
    cartao.diaVencimento,
  );
  assert.equal(faturas[0].referencia, primeira.referencia);
  assert.equal(
    faturas[0].vencimento.toISOString().slice(0, 10),
    somarDias(f.hoje, 5),
  );
  for (const fat of faturas) {
    assert.equal(fat.parcelas.length, 1);
    assert.equal(fat.parcelas[0].centavos, 10_000);
    assert.equal(String(fat.lancamento.valor), "100");
    assert.equal(fat.lancamento.direcao, "PAGAR");
    assert.equal(fat.lancamento.status, "ABERTO");
    assert.equal(fat.lancamento.composeDre, false);
    assert.equal(fat.lancamento.empresaId, f.empresa.id);
  }
  // Nenhum lançamento além das três faturas: a compra não é conta a pagar.
  assert.equal(
    await db.lancamento.count({ where: { unidadeId: f.unidade.id } }),
    3,
  );
  // Segunda compra à vista entra na mesma primeira fatura e soma.
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, { vezes: 1, valor: "129,90", descricao: "Gás" }),
  );
  const depois = await f.faturas(id);
  assert.equal(depois.length, 3);
  assert.equal(String(depois[0].lancamento.valor), "229.9");
  const tela = await consultarCartao(f.ctx, id);
  assert.equal(tela!.fatura!.referencia, primeira.referencia);
  assert.equal(tela!.fatura!.totalCentavos, 22_990);
  assert.equal(tela!.fatura!.compras.length, 2);
  assert.equal(tela!.fatura!.situacao, "ABERTA");
  assert.equal(tela!.cartao.usadoCentavos, 42_990);
});

test("compra repetida (inclusive em paralelo) não duplica; mesma chave com outros dados é recusada", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const dados = f.compra(id);
  const [a, b, c] = await Promise.all([
    lancarCompraNoCartao(f.ctx, dados),
    lancarCompraNoCartao(f.ctx, dados),
    lancarCompraNoCartao(f.ctx, dados),
  ]);
  assert.equal(a.id, b.id);
  assert.equal(a.id, c.id);
  assert.equal(await db.compraNoCartao.count({ where: { cartaoId: id } }), 1);
  assert.equal(
    await db.parcelaDeCartao.count({ where: { unidadeId: f.unidade.id } }),
    3,
  );
  const faturas = await f.faturas(id);
  assert.deepEqual(
    faturas.map((x) => String(x.lancamento.valor)),
    ["100", "100", "100"],
  );
  await assert.rejects(
    lancarCompraNoCartao(f.ctx, { ...dados, valor: "301.00" }),
    /chave já foi usada/,
  );
});

test("a despesa do cartão entra UMA vez na DRE, pela data da compra; a fatura e o pagamento não entram", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const periodo = mesDe(f.hoje);
  const antes = await consultarDre(f.ctx, periodo);
  assert.equal(antes.atual.resultado, 0);

  await lancarCompraNoCartao(f.ctx, f.compra(id));
  const comCompra = await consultarDre(f.ctx, periodo);
  // R$ 300 de despesa — não R$ 100 (só a 1ª parcela), não R$ 600 (compra + faturas).
  assert.equal(comCompra.atual.resultado, -300);
  assert.equal(comCompra.atual.totalDespesas, 300);
  assert.deepEqual(comCompra.cartao, {
    centavos: 30_000,
    quantidade: 1,
    aIdentificar: 0,
  });

  const [fatura] = await f.faturas(id);
  await pagarFatura(f.ctx, {
    chave: randomUUID(),
    faturaId: fatura.id,
    contaId: f.conta.id,
    valor: "100.00",
    dataPagamento: f.hoje,
  });
  const comPagamento = await consultarDre(f.ctx, periodo);
  assert.equal(comPagamento.atual.resultado, -300);
  assert.equal(comPagamento.atual.totalDespesas, 300);

  // Um período sem a compra (o mês seguinte, onde vencem faturas) fica zerado.
  const proximo = somarDias(`${f.hoje.slice(0, 7)}-28`, 10).slice(0, 7);
  const mesSeguinte = await consultarDre(f.ctx, {
    de: `${proximo}-01`,
    ate: `${proximo}-28`,
  });
  assert.equal(mesSeguinte.atual.resultado, 0);

  // Compra marcada para não compor o resultado fica de fora.
  const outro = await f.cartao();
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(outro.id, { composeDre: false, vezes: 1, valor: "50.00" }),
  );
  assert.equal((await consultarDre(f.ctx, periodo)).atual.resultado, -300);
});

test("visão geral: a fatura aparece no a pagar e na projeção, sem somar de novo as compras", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  await lancarCompraNoCartao(f.ctx, f.compra(id));
  const v = await consultarVisaoGeral(f.ctx);
  // Três faturas de R$ 100: R$ 300 em aberto, e só a primeira nos próximos 30 dias.
  assert.deepEqual(v.visao.pagar.emAberto, {
    centavos: 30_000,
    quantidade: 3,
  });
  assert.deepEqual(v.visao.pagar.seteDias, { centavos: 10_000, quantidade: 1 });
  assert.deepEqual(v.visao.pagar.trintaDias, {
    centavos: 10_000,
    quantidade: 1,
  });
  const saidas = v.visao.projecao.dias.reduce((s, d) => s + d.saidas, 0);
  assert.equal(saidas, 10_000);
  assert.equal(
    v.visao.projecao.dias.find((d) => d.dia === somarDias(f.hoje, 5))?.saidas,
    10_000,
  );
  assert.equal(v.saldo.centavos, 500_000);
  // A fatura tem categoria própria: não vira pendência "sem categoria".
  assert.equal(v.pendencias.semCategoria, 0);

  const [fatura] = await f.faturas(id);
  await pagarFatura(f.ctx, {
    chave: randomUUID(),
    faturaId: fatura.id,
    contaId: f.conta.id,
    valor: "100.00",
    dataPagamento: f.hoje,
  });
  const depois = await consultarVisaoGeral(f.ctx);
  assert.deepEqual(depois.visao.pagar.emAberto, {
    centavos: 20_000,
    quantidade: 2,
  });
  assert.equal(depois.visao.pagar.trintaDias.centavos, 0);
  // Saiu da conta uma vez: 5.000 − 100.
  assert.equal(depois.saldo.centavos, 490_000);
});

// --- PAGAMENTO --------------------------------------------------------------

test("pagar a fatura duas vezes em paralelo gera UMA saída; chaves diferentes não pagam em dobro", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  await lancarCompraNoCartao(f.ctx, f.compra(id, { vezes: 1 }));
  const [fatura] = await f.faturas(id);
  const pagamento = {
    chave: randomUUID(),
    faturaId: fatura.id,
    contaId: f.conta.id,
    valor: "300.00",
    dataPagamento: f.hoje,
  };
  const [a, b] = await Promise.all([
    pagarFatura(f.ctx, pagamento),
    pagarFatura(f.ctx, pagamento),
  ]);
  assert.equal(a.baixaId, b.baixaId);
  const baixas = await db.baixaFinanceira.findMany({
    where: { lancamentoId: fatura.lancamentoId },
  });
  assert.equal(baixas.length, 1);
  assert.equal(String(baixas[0].valor), "300");
  assert.equal(baixas[0].contaId, f.conta.id);
  const l = await db.lancamento.findUniqueOrThrow({
    where: { id: fatura.lancamentoId },
  });
  assert.equal(l.status, "QUITADO");
  // Dois cliques em telas diferentes (chaves diferentes), em paralelo: a
  // segunda é recusada porque não há mais saldo.
  const g = await fixture();
  const outro = await g.cartao();
  await lancarCompraNoCartao(g.ctx, g.compra(outro.id, { vezes: 1 }));
  const [fat2] = await g.faturas(outro.id);
  const tentativa = () =>
    pagarFatura(g.ctx, {
      chave: randomUUID(),
      faturaId: fat2.id,
      contaId: g.conta.id,
      valor: "300.00",
      dataPagamento: g.hoje,
    });
  const resultados = await Promise.allSettled([tentativa(), tentativa()]);
  assert.equal(resultados.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    await db.baixaFinanceira.count({
      where: { lancamentoId: fat2.lancamentoId },
    }),
    1,
  );
  const tela = await consultarCartao(g.ctx, outro.id, fat2.referencia);
  assert.equal(tela!.fatura!.situacao, "PAGA");
  assert.equal(tela!.fatura!.pagamentos.length, 1);
  assert.equal((await consultarVisaoGeral(g.ctx)).saldo.centavos, 470_000);
});

test("fatura de R$ 2.000 paga em R$ 700 + R$ 1.300 passa por R$ 1.300 e zero, sem segunda despesa", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, { vezes: 1, valor: "2.000,00" }),
  );
  const [fatura] = await f.faturas(id);
  const pagar = (valor: string) =>
    pagarFatura(f.ctx, {
      chave: randomUUID(),
      faturaId: fatura.id,
      contaId: f.conta.id,
      valor,
      dataPagamento: f.hoje,
    });
  await pagar("700.00");
  let tela = await consultarCartao(f.ctx, id, fatura.referencia);
  assert.equal(tela!.fatura!.saldoCentavos, 130_000);
  assert.notEqual(tela!.fatura!.situacao, "PAGA");
  await assert.rejects(pagar("1300.01"), /não pode exceder o saldo/);
  await pagar("1300.00");
  tela = await consultarCartao(f.ctx, id, fatura.referencia);
  assert.equal(tela!.fatura!.saldoCentavos, 0);
  assert.equal(tela!.fatura!.situacao, "PAGA");
  assert.equal(tela!.fatura!.pagamentos.length, 2);
  assert.equal(
    (await consultarDre(f.ctx, mesDe(f.hoje))).atual.totalDespesas,
    2000,
  );
  assert.equal((await consultarVisaoGeral(f.ctx)).saldo.centavos, 300_000);
  // Fatura paga não recebe compra nova.
  await assert.rejects(
    lancarCompraNoCartao(f.ctx, f.compra(id, { vezes: 1 })),
    /já está paga/,
  );
  // …mas a pessoa pode mandar a compra para a fatura seguinte.
  const seguinte = (await f.faturas(id)).length;
  assert.equal(seguinte, 1);
  const cartao = await db.cartaoDeCredito.findUniqueOrThrow({ where: { id } });
  const proxima = faturaDaCompra(
    somarDias(f.hoje, 1),
    cartao.diaFechamento,
    cartao.diaVencimento,
  ).referencia;
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, { vezes: 1, primeiraReferencia: proxima }),
  );
  assert.equal((await f.faturas(id)).length, 2);
});

test("o lançamento da fatura não pode ser editado nem cancelado à mão", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  await lancarCompraNoCartao(f.ctx, f.compra(id, { vezes: 1 }));
  const [fatura] = await f.faturas(id);
  await assert.rejects(
    cancelarIntegrado(f.ctx, fatura.lancamentoId),
    /fatura de um cartão/,
  );
  await assert.rejects(
    salvarLancamentoIntegrado(f.ctx, {
      id: fatura.lancamentoId,
      versao: fatura.lancamento.versao,
      empresaId: f.empresa.id,
      categoriaId: f.operacional.id,
      direcao: "PAGAR",
      descricao: "Fatura adulterada",
      valor: "1.00",
      vencimento: f.hoje,
      competencia: f.hoje,
      tipoPagamento: "PIX",
      historico: "Pagamento",
    }),
    /fatura de um cartão/,
  );
  // A baixa comum da tela de lançamentos continua valendo: é a mesma saída.
  await baixarIntegrado(f.ctx, {
    lancamentoId: fatura.lancamentoId,
    contaId: f.conta.id,
    valor: "300.00",
    dataPagamento: f.hoje,
    tipoPagamento: "PIX",
    chave: randomUUID(),
  });
  const tela = await consultarCartao(f.ctx, id, fatura.referencia);
  assert.equal(tela!.fatura!.situacao, "PAGA");
});

test("cancelar a compra tira as parcelas das faturas sem pagamento e preserva as de faturas pagas", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const compra = await lancarCompraNoCartao(f.ctx, f.compra(id));
  const outra = await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, { vezes: 1, valor: "40.00", descricao: "Gás" }),
  );
  const [primeira] = await f.faturas(id);
  await pagarFatura(f.ctx, {
    chave: randomUUID(),
    faturaId: primeira.id,
    contaId: f.conta.id,
    valor: "140.00",
    dataPagamento: f.hoje,
  });
  const r = await cancelarCompraNoCartao(f.ctx, compra.id);
  assert.deepEqual(r, { canceladas: 2, preservadas: 1 });
  const faturas = await f.faturas(id);
  assert.deepEqual(
    faturas.map((x) => [x.lancamento.status, String(x.lancamento.valor)]),
    [
      ["QUITADO", "140"],
      ["CANCELADO", "0"],
      ["CANCELADO", "0"],
    ],
  );
  // A DRE fica com o que sobrou da compra (a parcela paga) + a outra compra.
  assert.equal(
    (await consultarDre(f.ctx, mesDe(f.hoje))).atual.totalDespesas,
    140,
  );
  // Repetir não muda nada.
  assert.deepEqual(await cancelarCompraNoCartao(f.ctx, compra.id), {
    canceladas: 0,
    preservadas: 1,
  });
  assert.equal(
    (await consultarVisaoGeral(f.ctx)).visao.pagar.emAberto.centavos,
    0,
  );
  // A compra de uma fatura já paga não é cancelável.
  assert.deepEqual(await cancelarCompraNoCartao(f.ctx, outra.id), {
    canceladas: 0,
    preservadas: 1,
  });
  // Fatura zerada que volta a receber compra reabre o lançamento.
  const cartao = await db.cartaoDeCredito.findUniqueOrThrow({ where: { id } });
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, {
      vezes: 1,
      valor: "75.00",
      primeiraReferencia: faturas[1].referencia,
    }),
  );
  const reaberta = (await f.faturas(id))[1];
  assert.equal(reaberta.lancamento.status, "ABERTO");
  assert.equal(String(reaberta.lancamento.valor), "75");
  assert.equal(reaberta.lancamento.canceladoEm, null);
  assert.equal(cartao.id, id);
});

test("cartão de outra unidade não é visto nem recebe compra", async () => {
  const f = await fixture();
  const g = await fixture();
  const { id } = await f.cartao();
  assert.equal(await consultarCartao(g.ctx, id), null);
  await assert.rejects(
    lancarCompraNoCartao(g.ctx, g.compra(id)),
    /Cartão não encontrado/,
  );
  assert.equal((await listarCartoes(g.ctx)).cartoes.length, 0);
});

// --- GRUPO DE PARCELAS ------------------------------------------------------

test("cancelar o grupo de parcelas de uma vez preserva as já baixadas e exige confirmação", async () => {
  const f = await fixture();
  const r = await salvarLancamentoParcelado(f.ctx, {
    chave: randomUUID(),
    empresaId: f.empresa.id,
    categoriaId: f.operacional.id,
    direcao: "PAGAR",
    descricao: "Forno novo",
    valor: "4000.00",
    vezes: 4,
    vencimento: somarDias(f.hoje, 3),
    competencia: f.hoje,
    tipoPagamento: "BOLETO",
  });
  assert.equal(r.ids.length, 4);
  // 1ª quitada; 2ª com baixa parcial; 3ª e 4ª livres.
  const baixar = (lancamentoId: string, valor: string) =>
    baixarIntegrado(f.ctx, {
      lancamentoId,
      contaId: f.conta.id,
      valor,
      dataPagamento: f.hoje,
      tipoPagamento: "PIX",
      chave: randomUUID(),
    });
  await baixar(r.ids[0], "1000.00");
  await baixar(r.ids[1], "250.00");

  await assert.rejects(
    cancelarGrupoDeParcelas(f.ctx, { id: r.ids[2] }),
    /Confirme o cancelamento/,
  );
  const soVer: ContextoSessao = {
    ...f.ctx,
    ehDiretor: false,
    permissoes: new Set(["financeiro.ver"]),
  };
  await assert.rejects(
    cancelarGrupoDeParcelas(soVer, { id: r.ids[2], confirmar: true }),
  );
  const c = await cancelarGrupoDeParcelas(f.ctx, {
    id: r.ids[2],
    confirmar: true,
  });
  assert.equal(c.canceladas, 2);
  assert.equal(c.preservadas, 2);
  assert.equal(c.centavosCancelados, 200_000);
  const g = await grupoDeParcelas(f.ctx, r.ids[0]);
  assert.deepEqual(
    g!.parcelas.map((p) => p.status),
    ["QUITADO", "ABERTO", "CANCELADO", "CANCELADO"],
  );
  assert.equal(g!.resumo.pagoCentavos, 125_000);
  assert.equal(g!.resumo.abertoCentavos, 75_000);
  // Repetir (duplo clique) não cancela mais nada.
  const de_novo = await cancelarGrupoDeParcelas(f.ctx, {
    id: r.ids[0],
    confirmar: true,
  });
  assert.equal(de_novo.canceladas, 0);
  assert.equal(de_novo.preservadas, 2);
  // Lançamento avulso não tem grupo.
  const avulso = await salvarLancamentoIntegrado(f.ctx, {
    chave: randomUUID(),
    empresaId: f.empresa.id,
    categoriaId: f.operacional.id,
    direcao: "PAGAR",
    descricao: "Avulso",
    valor: "10.00",
    vencimento: f.hoje,
    competencia: f.hoje,
    tipoPagamento: "PIX",
    historico: "Pagamento",
  });
  await assert.rejects(
    cancelarGrupoDeParcelas(f.ctx, { id: avulso.id, confirmar: true }),
    /não faz parte de um parcelamento/,
  );
});

// --- MARGEM POR CANAL -------------------------------------------------------

test("margem por canal: receita por origem da Saipos, taxa com vigência e consolidado por soma", async () => {
  const f = await fixture();
  await db.saiposVinculo.create({
    data: {
      organizacaoId: f.org.id,
      unidadeId: f.unidade.id,
      lojaSaiposId: Math.floor(Math.random() * 2_000_000_000),
    },
  });
  const venda = (
    origem: string | null,
    dataTurno: string,
    totalCentavos: number,
    cancelada = false,
  ) =>
    db.saiposVenda.create({
      data: {
        organizacaoId: f.org.id,
        unidadeId: f.unidade.id,
        vendaExternaId: randomUUID(),
        dataTurno,
        totalCentavos,
        origem,
        cancelada,
        criadaNoSaiposEm: new Date(`${dataTurno}T15:00:00Z`),
        alteradaNoSaiposEm: new Date(`${dataTurno}T15:00:00Z`),
      },
    });
  await venda("ifood", "2026-11-05", 10_000);
  await venda("iFood", "2026-11-20", 30_000);
  await venda("salao", "2026-11-06", 20_000);
  await venda("salao", "2026-11-07", 99_999, true); // cancelada: fora
  await venda(null, "2026-11-08", 5_000);
  await venda("ifood", "2026-12-01", 77_000); // fora do período

  const periodo = { de: "2026-11-01", ate: "2026-11-30" };
  const semTaxa = await consultarMargemPorCanal(f.ctx, periodo);
  assert.deepEqual(
    semTaxa.margem.canais.map((c) => [c.canal, c.receitaCentavos, c.vendas]),
    [
      ["ifood", 40_000, 2],
      ["salao", 20_000, 1],
      ["sem-origem", 5_000, 1],
    ],
  );
  assert.equal(semTaxa.semOrigem, 1);
  assert.equal(semTaxa.margem.canais[0].taxa.situacao, "NAO_CADASTRADA");
  assert.equal(semTaxa.margem.consolidado.receitaCentavos, 65_000);
  assert.equal(semTaxa.margem.consolidado.vendas, 4);
  assert.equal(semTaxa.margem.consolidado.ticketMedioCentavos, 16_250);
  assert.equal(semTaxa.margem.consolidado.taxaCentavos, null);
  // Sem contagem nem compra, o CMV é indisponível — e a margem não é inventada.
  assert.equal(semTaxa.cmv.tipo, "INDISPONIVEL");
  assert.equal(semTaxa.margem.canais[0].cmvCentavos, null);

  // iFood: 12% até o dia 14, 20% + R$ 1,00 por pedido a partir do dia 15.
  const taxa = (extra: Record<string, unknown>) =>
    salvarTaxaDeCanal(f.ctx, {
      canal: "ifood",
      percentual: "12",
      fixo: "",
      vigenteDesde: "2026-11-01",
      ...extra,
    });
  const [a, b] = await Promise.all([taxa({}), taxa({})]);
  assert.equal(a.id, b.id);
  await taxa({ percentual: "20", fixo: "1,00", vigenteDesde: "2026-11-15" });
  await taxa({ canal: "salao", percentual: "0" });
  await taxa({ canal: "sem-origem", percentual: "0" });
  assert.equal(
    await db.taxaDeCanal.count({ where: { unidadeId: f.unidade.id } }),
    4,
  );
  const r = await consultarMargemPorCanal(f.ctx, periodo);
  const ifood = r.margem.canais[0];
  // 12% de 100,00 + 20% de 300,00 + 1,00 = 12 + 60 + 1 = 73,00
  assert.equal(ifood.taxa.situacao, "CADASTRADA");
  assert.equal(ifood.taxa.centavos, 7_300);
  assert.equal(ifood.depoisDaTaxaCentavos, 32_700);
  assert.equal(ifood.taxa.vigente?.percentualBps, 2000);
  assert.equal(r.margem.canais[1].taxa.centavos, 0);
  // Consolidado: soma dos valores.
  assert.equal(r.margem.consolidado.taxaCentavos, 7_300);
  assert.equal(r.margem.consolidado.depoisDaTaxaCentavos, 57_700);
  assert.equal(r.margem.consolidado.taxaEfetivaBps, 1123);
  assert.deepEqual(r.margem.consolidado.canaisSemTaxa, []);
  // Sem CMV: fica só a sobra depois da taxa.
  assert.equal(r.margem.consolidado.margemCentavos, null);

  // Quem não vê o resultado não vê a margem nem cadastra taxa.
  const semResultado: ContextoSessao = {
    ...f.ctx,
    ehDiretor: false,
    permissoes: new Set(["financeiro.ver", "financeiro.lancar"]),
  };
  await assert.rejects(consultarMargemPorCanal(semResultado, periodo));
  await assert.rejects(
    salvarTaxaDeCanal(semResultado, {
      canal: "ifood",
      percentual: "1",
      vigenteDesde: "2026-11-01",
    }),
  );
  await assert.rejects(taxa({ percentual: "101" }), /percentual de 0 a 100/);
});

// --- PF, ABERTURA, ENCARGO E ESTORNO ----------------------------------------

const naoDiretor = (ctx: ContextoSessao): ContextoSessao => ({
  ...ctx,
  ehDiretor: false,
  permissoes: new Set([
    "financeiro.ver",
    "financeiro.lancar",
    "financeiro.quitar",
  ]),
});

test("fatura em andamento entra na dívida e não no resultado; pagar não muda a DRE", async () => {
  const f = await fixture();
  const { id } = await f.cartao({ titularTipo: "PF", titularNome: "Dona" });
  const ref = faturaDaCompra(
    f.hoje,
    Number(f.hoje.slice(8)),
    Number(somarDias(f.hoje, 5).slice(8)),
  ).referencia;
  const abertura = f.compra(id, {
    tipo: "EM_ANDAMENTO",
    valor: "300.00",
    vezes: 10,
    parcelaAtual: 4,
    primeiraReferencia: ref,
    categoriaId: "",
  });
  const [a, b] = await Promise.all([
    lancarCompraNoCartao(f.ctx, abertura),
    lancarCompraNoCartao(f.ctx, abertura),
  ]);
  assert.equal(a.id, b.id, "duplo clique não duplica");
  assert.equal(a.faturas.length, 7, "só as parcelas 4 a 10");
  // Parte da fatura aberta já tinha sido paga antes de começar o controle.
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, {
      tipo: "PAGO_ANTES",
      valor: "100.00",
      vezes: 1,
      primeiraReferencia: ref,
      categoriaId: "",
    }),
  );
  let tela = (await consultarCartao(f.ctx, id, ref))!;
  assert.equal(tela.fatura!.totalCentavos, 20_000);
  const semDespesa = await consultarDre(f.ctx, mesDe(f.hoje));
  assert.equal(semDespesa.cartao.centavos, 0);

  await pagarFatura(f.ctx, {
    chave: randomUUID(),
    faturaId: tela.fatura!.id,
    contaId: f.conta.id,
    valor: "200.00",
    dataPagamento: f.hoje,
  });
  tela = (await consultarCartao(f.ctx, id, ref))!;
  assert.equal(tela.fatura!.situacao, "PAGA");
  const compra = tela.fatura!.compras.find((c) => c.tipo === "EM_ANDAMENTO")!;
  assert.deepEqual(
    [compra.andamento.faltam, compra.andamento.centavos],
    [6, 180_000],
  );
  const lista = await listarCartoes(f.ctx);
  assert.equal(lista.calendario.at(-1)!.liberaCentavos, 30_000);
  assert.equal((await consultarDre(f.ctx, mesDe(f.hoje))).cartao.centavos, 0);
  const baixas = await db.baixaFinanceira.count({
    where: { lancamento: { unidadeId: f.unidade.id } },
  });
  assert.equal(baixas, 1, "o pagamento anterior não sai da conta de novo");
});

test("gasto pessoal pesa na fatura, só a direção vê e fica fora do resultado", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const equipe = naoDiretor(f.ctx);
  const um = { vezes: 1, valor: "100.00" };
  await lancarCompraNoCartao(f.ctx, f.compra(id, um));
  const pessoal = await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, {
      ...um,
      descricao: "Presente da filha",
      valor: "50.00",
      finalidade: "PESSOAL",
      categoriaId: "",
    }),
  );
  const duvida = await lancarCompraNoCartao(
    equipe,
    f.compra(id, {
      ...um,
      valor: "30.00",
      finalidade: "A_IDENTIFICAR",
      categoriaId: "",
    }),
  );
  const dono = (await consultarCartao(f.ctx, id))!;
  const time = (await consultarCartao(equipe, id))!;
  assert.equal(dono.fatura!.totalCentavos, 18_000);
  assert.equal(time.fatura!.totalCentavos, 18_000, "a dívida é a mesma");
  assert.equal(time.fatura!.restritoCentavos, 5_000);
  assert.ok(!JSON.stringify(time).includes("Presente da filha"));
  assert.equal(dono.fatura!.restritoCentavos, 0);

  let dre = await consultarDre(f.ctx, mesDe(f.hoje));
  assert.equal(dre.cartao.centavos, 10_000);
  assert.equal(dre.cartao.aIdentificar, 1);

  const negado = /Só a direção/;
  await assert.rejects(cancelarCompraNoCartao(equipe, pessoal.id), negado);
  await assert.rejects(
    classificarNoCartao(equipe, {
      compraId: pessoal.id,
      finalidade: "OPERACAO",
      categoriaId: f.operacional.id,
    }),
    negado,
  );
  await assert.rejects(
    lancarCompraNoCartao(
      equipe,
      f.compra(id, { ...um, finalidade: "PESSOAL", categoriaId: "" }),
    ),
    negado,
  );
  // Identificada como da operação, a compra passa a contar; a fatura não muda.
  await classificarNoCartao(equipe, {
    compraId: duvida.id,
    finalidade: "OPERACAO",
    categoriaId: f.operacional.id,
  });
  dre = await consultarDre(f.ctx, mesDe(f.hoje));
  assert.equal(dre.cartao.centavos, 13_000);
  assert.equal(dre.cartao.aIdentificar, 0);
  assert.equal(
    (await consultarCartao(f.ctx, id))!.fatura!.totalCentavos,
    18_000,
  );
});

test("encargo vai para Financeiras e pede evidência; estorno abate a compra de origem", async () => {
  const f = await fixture();
  const { id } = await f.cartao();
  const um = { vezes: 1, categoriaId: "" };
  const compra = await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, { vezes: 1, valor: "200.00" }),
  );
  await assert.rejects(
    lancarCompraNoCartao(
      f.ctx,
      f.compra(id, { ...um, tipo: "ENCARGO", valor: "15.00" }),
    ),
    /onde o encargo aparece/,
  );
  await lancarCompraNoCartao(
    f.ctx,
    f.compra(id, {
      ...um,
      tipo: "ENCARGO",
      valor: "15.00",
      observacao: "Página 2",
    }),
  );
  const estorno = (valor: string) =>
    lancarCompraNoCartao(
      f.ctx,
      f.compra(id, {
        ...um,
        tipo: "ESTORNO",
        valor,
        compraDeOrigemId: compra.id,
      }),
    );
  const e = await estorno("50.00");
  await assert.rejects(estorno("150.01"), /passa do valor da compra/);
  const { fatura } = (await consultarCartao(f.ctx, id))!;
  assert.equal(fatura!.totalCentavos, 16_500);
  assert.equal(fatura!.encargosCentavos, 1_500);
  assert.equal(
    fatura!.compras.find((c) => c.tipo === "ESTORNO")!.origem,
    "Conserto do forno",
  );
  const dre = await consultarDre(f.ctx, mesDe(f.hoje));
  assert.equal(dre.cartao.centavos, 16_500);
  await assert.rejects(
    cancelarCompraNoCartao(f.ctx, compra.id),
    /Cancele o estorno antes/,
  );
  await cancelarCompraNoCartao(f.ctx, e.id);
  assert.equal(
    (await consultarCartao(f.ctx, id))!.fatura!.totalCentavos,
    21_500,
  );
  const pf = { titularTipo: "PF", titularNome: "" };
  await assert.rejects(f.cartao(pf), /nome do titular/);
});
