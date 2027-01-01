import { createHash } from "node:crypto";

import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";

import { centavos, dataBancaria, diaNoFuso, reais } from "../schemas/bancos";
import {
  CHAVE_DE_FATURA,
  cartaoEntrada,
  compraNoCartaoEntrada,
  nomeDaReferencia,
  pagamentoDeFaturaEntrada,
  planejarCompraNoCartao,
  situacaoDaFatura,
  totalDaFatura,
  type CicloDaFatura,
} from "../schemas/cartoes";
import { auditar, registrarBaixa, transacaoFinanceira } from "./integrado";
import { fusoDaUnidade } from "./titulos-abertos";

type Tx = Prisma.TransactionClient;

/**
 * CARTÕES DE CRÉDITO E FATURAS.
 *
 * Três fatos, cada um contado uma vez:
 *
 *   a COMPRA   → despesa na DRE, pela data da compra (`CompraNoCartao`);
 *   a FATURA   → a conta a pagar: UM lançamento por cartão e mês, que não
 *                compõe o resultado e vale a soma das parcelas que caíram nela;
 *   o PAGAMENTO→ uma baixa comum nesse lançamento: sai da conta, não cria
 *                despesa.
 *
 * Como a compra não é um lançamento, ela nunca aparece no "a pagar": quem
 * aparece é a fatura. A visão geral e a projeção de caixa não precisaram
 * mudar — elas já leem lançamentos em aberto.
 *
 * O valor do lançamento da fatura é mantido aqui (`sincronizarFatura`) na
 * mesma transação em que uma parcela entra ou sai; por isso a edição e o
 * cancelamento manuais desse lançamento são recusados em `integrado.ts`.
 */

const CATEGORIA_DA_FATURA = "Fatura de cartão de crédito";

const escopo = (ctx: ContextoSessao, unidadeId: string) => ({
  organizacaoId: ctx.organizacao.id,
  unidadeId,
});

const dia = (d: Date) => d.toISOString().slice(0, 10);

/** O que já foi pago de um lançamento, pelas baixas não estornadas. */
function pagoDe(l: {
  valorQuitado: Prisma.Decimal | null;
  baixas: { valor: Prisma.Decimal }[];
}) {
  return Number(
    l.baixas.length
      ? l.baixas.reduce((s, b) => s + centavos(b.valor), 0n)
      : centavos(l.valorQuitado ?? 0),
  );
}

// ---------------------------------------------------------------------------
// Cadastro do cartão
// ---------------------------------------------------------------------------

export async function salvarCartao(ctx: ContextoSessao, entrada: unknown) {
  const dados = cartaoEntrada.parse(entrada);
  if (!dados.id && !dados.chave)
    throw new Error("Atualize a tela para obter uma chave de cadastro.");
  const limiteCentavos = dados.limite ? Number(centavos(dados.limite)) : null;
  if (limiteCentavos !== null && limiteCentavos <= 0)
    throw new Error("O limite precisa ser maior que zero, ou fique em branco.");
  return transacaoFinanceira(ctx, "financeiro.lancar", async (tx, u) => {
    if (!dados.id) {
      const anterior = await tx.cartaoDeCredito.findUnique({
        where: { unidadeId_chave: { unidadeId: u, chave: dados.chave! } },
      });
      // Duplo clique: devolve o cartão que a primeira requisição criou.
      if (anterior) return { id: anterior.id, repetida: true };
    }
    const conta = await tx.contaFinanceira.findFirst({
      where: {
        id: dados.contaId,
        unidadeId: u,
        empresaId: dados.empresaId,
        ativa: true,
        empresa: { ativa: true },
      },
    });
    if (!conta)
      throw new Error(
        "Escolha uma conta ativa da mesma empresa do cartão: é dela que a fatura sai.",
      );
    const mesmoNome = await tx.cartaoDeCredito.findFirst({
      where: {
        unidadeId: u,
        nome: { equals: dados.nome, mode: "insensitive" },
        ...(dados.id ? { id: { not: dados.id } } : {}),
      },
    });
    if (mesmoNome) throw new Error("Já existe um cartão com este nome.");
    const campos = {
      nome: dados.nome,
      contaId: dados.contaId,
      diaFechamento: dados.diaFechamento,
      diaVencimento: dados.diaVencimento,
      limiteCentavos,
      ativo: dados.ativo,
    };
    if (!dados.id) {
      const novo = await tx.cartaoDeCredito.create({
        data: {
          ...campos,
          ...escopo(ctx, u),
          empresaId: dados.empresaId,
          chave: dados.chave!,
          criadoPorId: ctx.usuario.id,
        },
      });
      await auditar(tx, ctx, "CartaoDeCredito", novo.id, null, novo);
      return { id: novo.id, repetida: false };
    }
    const antes = await tx.cartaoDeCredito.findFirst({
      where: { id: dados.id, unidadeId: u },
    });
    if (!antes) throw new Error("Cartão não encontrado.");
    if (antes.versao !== dados.versao)
      throw new Error(
        "O cartão mudou em outra tela. Atualize e tente de novo.",
      );
    // A empresa não muda: as faturas já lançadas pertencem a ela, e a baixa
    // exige conta da mesma empresa.
    if (antes.empresaId !== dados.empresaId)
      throw new Error(
        "A empresa do cartão não pode mudar. Cadastre outro cartão para outro CNPJ.",
      );
    const salvo = await tx.cartaoDeCredito.update({
      where: { id: antes.id },
      data: { ...campos, versao: { increment: 1 } },
    });
    await auditar(tx, ctx, "CartaoDeCredito", salvo.id, antes, salvo);
    return { id: salvo.id, repetida: false };
  });
}

// ---------------------------------------------------------------------------
// Faturas
// ---------------------------------------------------------------------------

/** A fatura do cartão naquele ciclo; cria a fatura e o lançamento se faltam. */
async function obterFatura(
  tx: Tx,
  ctx: ContextoSessao,
  u: string,
  cartao: { id: string; nome: string; empresaId: string },
  ciclo: CicloDaFatura,
) {
  const existente = await tx.faturaDeCartao.findUnique({
    where: {
      cartaoId_referencia: {
        cartaoId: cartao.id,
        referencia: ciclo.referencia,
      },
    },
    include: {
      lancamento: { include: { baixas: { where: { estornadoEm: null } } } },
    },
  });
  if (existente) return existente;
  // Uma categoria própria, fora do resultado: a fatura não fica "sem
  // categoria" nas pendências e, mesmo que alguém marque o lançamento para o
  // resultado, a categoria o mantém fora.
  const categoria = await tx.categoriaFinanceira.upsert({
    where: {
      organizacaoId_nome: {
        organizacaoId: ctx.organizacao.id,
        nome: CATEGORIA_DA_FATURA,
      },
    },
    update: {},
    create: {
      organizacaoId: ctx.organizacao.id,
      nome: CATEGORIA_DA_FATURA,
      tipo: "DESPESA",
      grupo: "Cartões",
      entraDre: false,
      ehSistema: true,
    },
  });
  const lancamento = await tx.lancamento.create({
    data: {
      unidadeId: u,
      empresaId: cartao.empresaId,
      categoriaId: categoria.id,
      direcao: "PAGAR",
      descricao: `Fatura ${cartao.nome} · ${nomeDaReferencia(ciclo.referencia)}`,
      valor: "0.00",
      vencimento: dataBancaria(ciclo.vencimento),
      competencia: dataBancaria(ciclo.fechamento),
      tipoPagamento: "CREDITO",
      historico: "Pagamento",
      observacao:
        "Fatura de cartão de crédito. O valor é a soma das compras; veja e altere em Cartões.",
      // A despesa já entrou no resultado pela data de cada compra.
      composeDre: false,
      criadoPorId: ctx.usuario.id,
      chaveCriacao: `${CHAVE_DE_FATURA}${cartao.id}:${ciclo.referencia}`,
    },
  });
  return tx.faturaDeCartao.create({
    data: {
      ...escopo(ctx, u),
      cartaoId: cartao.id,
      referencia: ciclo.referencia,
      fechamento: dataBancaria(ciclo.fechamento),
      vencimento: dataBancaria(ciclo.vencimento),
      lancamentoId: lancamento.id,
    },
    include: {
      lancamento: { include: { baixas: { where: { estornadoEm: null } } } },
    },
  });
}

/**
 * Faz o lançamento da fatura valer a soma das parcelas vivas. Fatura que
 * ficou sem parcela nenhuma tem o lançamento cancelado (não há o que pagar);
 * se voltar a receber compra, o lançamento reabre.
 */
async function sincronizarFatura(tx: Tx, faturaId: string) {
  const fatura = await tx.faturaDeCartao.findUniqueOrThrow({
    where: { id: faturaId },
    include: {
      parcelas: { select: { centavos: true, canceladaEm: true } },
      lancamento: { include: { baixas: { where: { estornadoEm: null } } } },
    },
  });
  const total = totalDaFatura(
    fatura.parcelas.map((p) => ({
      centavos: p.centavos,
      cancelada: !!p.canceladaEm,
    })),
  );
  const pago = pagoDe(fatura.lancamento);
  if (total < pago)
    throw new Error(
      "A fatura já tem pagamento maior que o novo total. Estorne o pagamento antes.",
    );
  await tx.lancamento.update({
    where: { id: fatura.lancamentoId },
    data: {
      valor: reais(BigInt(total)),
      status: total === 0 ? "CANCELADO" : pago >= total ? "QUITADO" : "ABERTO",
      canceladoEm: total === 0 ? new Date() : null,
      versao: { increment: 1 },
    },
  });
  return total;
}

// ---------------------------------------------------------------------------
// Compra no cartão
// ---------------------------------------------------------------------------

/**
 * Lança uma despesa no cartão, à vista ou parcelada. Cada parcela cai na
 * fatura do seu ciclo; as faturas (e os lançamentos a pagar delas) nascem
 * conforme a necessidade.
 *
 * IDEMPOTÊNCIA: a chave do formulário é única por unidade. Repetir devolve a
 * compra já criada; reusar a chave com outros dados é recusado.
 */
export async function lancarCompraNoCartao(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const dados = compraNoCartaoEntrada.parse(entrada);
  const { chave, ...corpo } = dados;
  const assinatura = createHash("sha256")
    .update(JSON.stringify(corpo))
    .digest("hex");
  return transacaoFinanceira(ctx, "financeiro.lancar", async (tx, u) => {
    const anterior = await tx.compraNoCartao.findUnique({
      where: { unidadeId_chave: { unidadeId: u, chave } },
      include: { parcelas: { include: { fatura: true } } },
    });
    if (anterior) {
      if (anterior.assinatura !== assinatura)
        throw new Error("Esta chave já foi usada com outros dados.");
      return {
        id: anterior.id,
        faturas: [
          ...new Set(anterior.parcelas.map((p) => p.fatura.referencia)),
        ],
        repetida: true,
      };
    }
    const cartao = await tx.cartaoDeCredito.findFirst({
      where: { id: dados.cartaoId, unidadeId: u },
    });
    if (!cartao) throw new Error("Cartão não encontrado nesta unidade.");
    if (!cartao.ativo)
      throw new Error("Este cartão está inativo. Reative-o para lançar.");
    const categoria = await tx.categoriaFinanceira.findFirst({
      where: {
        id: dados.categoriaId,
        organizacaoId: ctx.organizacao.id,
        ativa: true,
        tipo: "DESPESA",
      },
    });
    if (!categoria) throw new Error("Escolha uma categoria de despesa ativa.");
    const parcelas = planejarCompraNoCartao({
      totalCentavos: Number(centavos(dados.valor)),
      vezes: dados.vezes,
      dia: dados.data,
      diaFechamento: cartao.diaFechamento,
      diaVencimento: cartao.diaVencimento,
      primeiraReferencia: dados.primeiraReferencia,
    });
    const compra = await tx.compraNoCartao.create({
      data: {
        ...escopo(ctx, u),
        cartaoId: cartao.id,
        descricao: dados.descricao,
        data: dataBancaria(dados.data),
        totalCentavos: Number(centavos(dados.valor)),
        vezes: dados.vezes,
        categoriaId: categoria.id,
        composeDre: dados.composeDre,
        observacao: dados.observacao || null,
        chave,
        assinatura,
        criadoPorId: ctx.usuario.id,
      },
    });
    const faturas: string[] = [];
    for (const p of parcelas) {
      const fatura = await obterFatura(tx, ctx, u, cartao, p);
      // Fatura quitada é história fechada: o banco já recebeu por ela.
      if (fatura.lancamento.status === "QUITADO")
        throw new Error(
          `A fatura de ${nomeDaReferencia(p.referencia)} já está paga. Escolha a fatura seguinte como primeira, ou estorne o pagamento para incluir a compra.`,
        );
      await tx.parcelaDeCartao.create({
        data: {
          ...escopo(ctx, u),
          compraId: compra.id,
          faturaId: fatura.id,
          numero: p.numero,
          centavos: p.centavos,
        },
      });
      await sincronizarFatura(tx, fatura.id);
      faturas.push(p.referencia);
    }
    await auditar(tx, ctx, "CompraNoCartao", compra.id, null, {
      ...compra,
      parcelas,
    });
    return { id: compra.id, faturas, repetida: false };
  });
}

/**
 * Cancela uma compra do cartão. As parcelas de faturas que já receberam
 * pagamento ficam (o dinheiro saiu por elas); as demais são canceladas e o
 * valor das faturas diminui. Repetir não muda nada.
 */
export async function cancelarCompraNoCartao(ctx: ContextoSessao, id: string) {
  return transacaoFinanceira(ctx, "financeiro.lancar", async (tx, u) => {
    const compra = await tx.compraNoCartao.findFirst({
      where: { id, unidadeId: u },
      include: {
        parcelas: {
          include: {
            fatura: {
              include: {
                lancamento: {
                  include: { baixas: { where: { estornadoEm: null } } },
                },
              },
            },
          },
        },
      },
    });
    if (!compra) throw new Error("Compra não encontrada.");
    const vivas = compra.parcelas.filter((p) => !p.canceladaEm);
    const livres = vivas.filter(
      (p) =>
        p.fatura.lancamento.status !== "QUITADO" &&
        pagoDe(p.fatura.lancamento) === 0,
    );
    const agora = new Date();
    for (const p of livres) {
      await tx.parcelaDeCartao.update({
        where: { id: p.id },
        data: { canceladaEm: agora },
      });
      await sincronizarFatura(tx, p.faturaId);
    }
    const preservadas = vivas.length - livres.length;
    if (livres.length && preservadas === 0)
      await tx.compraNoCartao.update({
        where: { id: compra.id },
        data: { canceladaEm: agora, canceladaPorId: ctx.usuario.id },
      });
    if (livres.length)
      await auditar(tx, ctx, "CompraNoCartao", compra.id, compra, {
        canceladas: livres.map((p) => p.numero),
        preservadas,
      });
    return { canceladas: livres.length, preservadas };
  });
}

// ---------------------------------------------------------------------------
// Pagamento da fatura
// ---------------------------------------------------------------------------

/**
 * Paga a fatura (inteira ou em parte): UMA baixa no lançamento da fatura, na
 * conta escolhida. É a baixa comum do módulo — mesma trava de saldo, mesma
 * idempotência pela chave: dois cliques geram uma saída só.
 */
export async function pagarFatura(ctx: ContextoSessao, entrada: unknown) {
  const dados = pagamentoDeFaturaEntrada.parse(entrada);
  return transacaoFinanceira(ctx, "financeiro.quitar", async (tx, u) => {
    const fatura = await tx.faturaDeCartao.findFirst({
      where: { id: dados.faturaId, unidadeId: u },
      include: { cartao: { select: { nome: true } } },
    });
    if (!fatura) throw new Error("Fatura não encontrada.");
    const baixa = await registrarBaixa(tx, ctx, u, {
      lancamentoId: fatura.lancamentoId,
      contaId: dados.contaId,
      valor: dados.valor,
      dataPagamento: dados.dataPagamento,
      tipoPagamento: "DEBITO_CONTA",
      complemento: `Fatura ${fatura.cartao.nome} · ${nomeDaReferencia(fatura.referencia)}`,
      chave: dados.chave,
    });
    return { baixaId: baixa.id, lancamentoId: fatura.lancamentoId };
  });
}

// ---------------------------------------------------------------------------
// Leituras
// ---------------------------------------------------------------------------

type FaturaComValores = Prisma.FaturaDeCartaoGetPayload<{
  include: {
    parcelas: { select: { centavos: true; canceladaEm: true } };
    lancamento: { include: { baixas: true } };
  };
}>;

function resumoDaFatura(f: FaturaComValores, hoje: string) {
  const totalCentavos = totalDaFatura(
    f.parcelas.map((p) => ({
      centavos: p.centavos,
      cancelada: !!p.canceladaEm,
    })),
  );
  const pagoCentavos = pagoDe(f.lancamento);
  return {
    id: f.id,
    referencia: f.referencia,
    fechamento: dia(f.fechamento),
    vencimento: dia(f.vencimento),
    totalCentavos,
    pagoCentavos,
    saldoCentavos: Math.max(0, totalCentavos - pagoCentavos),
    situacao: situacaoDaFatura({
      hoje,
      fechamento: dia(f.fechamento),
      totalCentavos,
      pagoCentavos,
    }),
    lancamentoId: f.lancamentoId,
  };
}

const incluirValores = {
  parcelas: { select: { centavos: true, canceladaEm: true } },
  lancamento: { include: { baixas: { where: { estornadoEm: null } } } },
} as const;

/** Os cartões da unidade, com o uso do limite e a próxima fatura a pagar. */
export async function listarCartoes(ctx: ContextoSessao) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, u) => {
    const hoje = diaNoFuso(new Date(), await fusoDaUnidade(tx, u));
    // Uma consulta por vez: a transação usa uma conexão só.
    const cartoes = await tx.cartaoDeCredito.findMany({
      where: { unidadeId: u },
      orderBy: [{ ativo: "desc" }, { nome: "asc" }],
      include: {
        empresa: { select: { nome: true } },
        conta: { select: { nome: true } },
        faturas: { orderBy: { vencimento: "asc" }, include: incluirValores },
      },
    });
    const empresas = await tx.empresaFinanceira.findMany({
      where: { ...escopo(ctx, u), ativa: true },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    });
    const contas = await tx.contaFinanceira.findMany({
      where: { unidadeId: u, ativa: true, empresaId: { not: null } },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true, empresaId: true },
    });
    const categorias = await tx.categoriaFinanceira.findMany({
      where: {
        organizacaoId: ctx.organizacao.id,
        ativa: true,
        tipo: "DESPESA",
        nome: { not: CATEGORIA_DA_FATURA },
      },
      orderBy: [{ codigo: "asc" }, { nome: "asc" }],
      select: { id: true, nome: true, codigo: true },
    });
    return {
      hoje,
      empresas,
      contas,
      categorias,
      permissoes: {
        lancar: pode(ctx, "financeiro.lancar"),
        quitar: pode(ctx, "financeiro.quitar"),
      },
      cartoes: cartoes.map((c) => {
        const faturas = c.faturas.map((f) => resumoDaFatura(f, hoje));
        const emAberto = faturas.filter((f) => f.saldoCentavos > 0);
        return {
          id: c.id,
          nome: c.nome,
          versao: c.versao,
          ativo: c.ativo,
          empresaId: c.empresaId,
          empresa: c.empresa.nome,
          contaId: c.contaId,
          conta: c.conta.nome,
          diaFechamento: c.diaFechamento,
          diaVencimento: c.diaVencimento,
          limiteCentavos: c.limiteCentavos,
          /** Tudo o que ainda se deve no cartão, de todas as faturas. */
          usadoCentavos: emAberto.reduce((s, f) => s + f.saldoCentavos, 0),
          /** A fatura com saldo que vence primeiro. */
          proxima: emAberto[0] ?? null,
          faturasEmAberto: emAberto.length,
        };
      }),
    };
  });
}

export type DadosDosCartoes = Awaited<ReturnType<typeof listarCartoes>>;

/**
 * Um cartão: as faturas (o calendário até a última parcela) e, da fatura
 * escolhida, as compras e os pagamentos. Sem referência, abre a primeira
 * fatura com saldo; sem nenhuma, a mais recente.
 */
export async function consultarCartao(
  ctx: ContextoSessao,
  cartaoId: string,
  referencia?: string,
) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, u) => {
    const hoje = diaNoFuso(new Date(), await fusoDaUnidade(tx, u));
    const cartao = await tx.cartaoDeCredito.findFirst({
      where: { id: cartaoId, unidadeId: u },
      include: {
        empresa: { select: { nome: true } },
        conta: { select: { nome: true } },
        faturas: { orderBy: { vencimento: "asc" }, include: incluirValores },
      },
    });
    if (!cartao) return null;
    const faturas = cartao.faturas
      .map((f) => resumoDaFatura(f, hoje))
      // Fatura que ficou sem compra nenhuma (tudo cancelado) não polui a lista.
      .filter((f) => f.totalCentavos > 0 || f.referencia === referencia);
    const escolhida =
      faturas.find((f) => f.referencia === referencia) ??
      faturas.find((f) => f.saldoCentavos > 0) ??
      faturas.at(-1) ??
      null;
    const parcelas = await (escolhida
      ? tx.parcelaDeCartao.findMany({
          where: { unidadeId: u, faturaId: escolhida.id },
          orderBy: [
            { compra: { data: "asc" } },
            { compra: { criadoEm: "asc" } },
          ],
          include: {
            compra: {
              include: { categoria: { select: { nome: true } } },
            },
          },
        })
      : []);
    const baixas = await (escolhida
      ? tx.baixaFinanceira.findMany({
          where: {
            ...escopo(ctx, u),
            lancamentoId: escolhida.lancamentoId,
            estornadoEm: null,
          },
          orderBy: [{ dataPagamento: "asc" }, { criadoEm: "asc" }],
          include: { conta: { select: { nome: true } } },
        })
      : []);
    const contas = await tx.contaFinanceira.findMany({
      where: { unidadeId: u, ativa: true, empresaId: cartao.empresaId },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    });
    const categorias = await tx.categoriaFinanceira.findMany({
      where: {
        organizacaoId: ctx.organizacao.id,
        ativa: true,
        tipo: "DESPESA",
        nome: { not: CATEGORIA_DA_FATURA },
      },
      orderBy: [{ codigo: "asc" }, { nome: "asc" }],
      select: { id: true, nome: true, codigo: true },
    });
    const emAberto = faturas.filter((f) => f.saldoCentavos > 0);
    return {
      hoje,
      cartao: {
        id: cartao.id,
        nome: cartao.nome,
        ativo: cartao.ativo,
        empresa: cartao.empresa.nome,
        contaId: cartao.contaId,
        conta: cartao.conta.nome,
        diaFechamento: cartao.diaFechamento,
        diaVencimento: cartao.diaVencimento,
        limiteCentavos: cartao.limiteCentavos,
        usadoCentavos: emAberto.reduce((s, f) => s + f.saldoCentavos, 0),
      },
      faturas,
      fatura: escolhida && {
        ...escolhida,
        compras: parcelas.map((p) => ({
          parcelaId: p.id,
          compraId: p.compraId,
          descricao: p.compra.descricao,
          data: dia(p.compra.data),
          categoria: p.compra.categoria.nome,
          numero: p.numero,
          vezes: p.compra.vezes,
          centavos: p.centavos,
          totalDaCompraCentavos: p.compra.totalCentavos,
          composeDre: p.compra.composeDre,
          cancelada: !!p.canceladaEm,
        })),
        pagamentos: baixas.map((b) => ({
          id: b.id,
          data: dia(b.dataPagamento),
          centavos: Number(centavos(b.valor)),
          conta: b.conta.nome,
        })),
      },
      contas,
      categorias,
      permissoes: {
        lancar: pode(ctx, "financeiro.lancar"),
        quitar: pode(ctx, "financeiro.quitar"),
      },
    };
  });
}

export type DadosDoCartao = NonNullable<
  Awaited<ReturnType<typeof consultarCartao>>
>;

/**
 * As compras no cartão que compõem a DRE de um período, pela data da compra.
 * Vale o que sobrou de cada compra (parcelas não canceladas). Recebe a
 * transação de quem chama — a DRE decide a permissão.
 */
export async function comprasNoCartaoDoPeriodo(
  tx: Tx,
  {
    unidadeId,
    de,
    ate,
    empresaId,
  }: { unidadeId: string; de: string; ate: string; empresaId?: string | null },
) {
  const compras = await tx.compraNoCartao.findMany({
    where: {
      unidadeId,
      data: { gte: dataBancaria(de), lte: dataBancaria(ate) },
      ...(empresaId ? { cartao: { empresaId } } : {}),
    },
    select: {
      composeDre: true,
      parcelas: { select: { centavos: true, canceladaEm: true } },
      categoria: {
        select: { id: true, nome: true, grupoDre: true, entraDre: true },
      },
    },
  });
  return compras
    .map((c) => ({
      centavos: totalDaFatura(
        c.parcelas.map((p) => ({
          centavos: p.centavos,
          cancelada: !!p.canceladaEm,
        })),
      ),
      composeDre: c.composeDre,
      categoria: c.categoria,
    }))
    .filter((c) => c.centavos > 0);
}
