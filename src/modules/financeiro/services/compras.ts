import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";

import { centavos, diaNoFuso } from "../schemas/bancos";
import { valorLiquido } from "../schemas/conciliacao-inter";
import { resumirGrupo, type ParcelaDoGrupo } from "../schemas/parcelas";
import { diaDoVencimento, somarDias } from "../schemas/visao-geral";
import { transacaoFinanceira } from "./integrado";
import { fusoDaUnidade } from "./titulos-abertos";

/**
 * COMPRA ↔ ESTOQUE ↔ FINANCEIRO, do lado do Financeiro.
 *
 * O Estoque lança a nota (o FATO: chegou mercadoria, de quem, por quanto). O
 * Financeiro lê esse fato — nunca o escreve — e cria a OBRIGAÇÃO de pagar.
 * A costura é de dado: `Lancamento.notaEntradaId`, único. Com parcelas, a
 * primeira carrega o vínculo e as demais o mesmo `grupoParcelas`.
 *
 * Uma compra não vira CMV por ter sido paga. Ela entra no estoque; o custo só
 * vira CMV quando a mercadoria é consumida — e essa conta é do Estoque.
 */

type Tx = Prisma.TransactionClient;

export type SituacaoFinanceiraDaNota =
  "SEM_CONTA" | "ABERTA" | "PARCIAL" | "PAGA" | "CANCELADA" | "RESTRITA";

const soDigitos = (v: string | null | undefined) =>
  (v ?? "").replace(/\D/g, "");

/** "28 dias", "30/60", "à vista" → o primeiro número, como no cadastro antigo. */
function diasDaCondicao(condicao: string | null) {
  const achado = condicao ? /\d+/.exec(condicao) : null;
  if (!achado) return null;
  const dias = Number(achado[0]);
  return dias >= 0 && dias <= 365 ? dias : null;
}

const incluirConta = {
  baixas: {
    orderBy: { dataPagamento: "asc" as const },
    include: { conta: { select: { nome: true } } },
  },
  empresa: { select: { nome: true } },
  pessoa: { select: { nome: true } },
  categoria: { select: { nome: true, grupoDre: true } },
};
type Conta = Prisma.LancamentoGetPayload<{ include: typeof incluirConta }>;

function paraParcela(l: Conta, fuso: string): ParcelaDoGrupo {
  const ativas = l.baixas.filter((b) => !b.estornadoEm);
  return {
    id: l.id,
    parcela: l.parcela,
    status: l.status,
    dia: diaDoVencimento(l.vencimento, fuso),
    liquidoCentavos: Number(valorLiquido(l)),
    pagoCentavos: Number(
      ativas.length
        ? ativas.reduce((s, b) => s + centavos(b.valor), 0n)
        : centavos(l.valorQuitado ?? 0),
    ),
  };
}

/** Todas as contas de uma nota: a que carrega o vínculo e as do mesmo grupo. */
async function contasDasNotas(tx: Tx, unidadeId: string, notaIds: string[]) {
  const primeiras = await tx.lancamento.findMany({
    where: { unidadeId, notaEntradaId: { in: notaIds } },
    include: incluirConta,
  });
  const grupos = primeiras
    .map((l) => l.grupoParcelas)
    .filter((g): g is string => !!g);
  const irmas = grupos.length
    ? await tx.lancamento.findMany({
        where: {
          unidadeId,
          grupoParcelas: { in: grupos },
          id: { notIn: primeiras.map((l) => l.id) },
        },
        include: incluirConta,
      })
    : [];
  const porNota = new Map<string, Conta[]>();
  for (const l of primeiras) {
    const todas = [
      l,
      ...irmas.filter((i) => i.grupoParcelas === l.grupoParcelas),
    ].sort(
      (a, b) =>
        (a.parcela ?? 0) - (b.parcela ?? 0) ||
        a.vencimento.getTime() - b.vencimento.getTime(),
    );
    porNota.set(l.notaEntradaId!, todas);
  }
  return porNota;
}

function situacaoDe(
  contas: Conta[] | undefined,
  fuso: string,
  verRestritos: boolean,
) {
  if (!contas?.length)
    return { situacao: "SEM_CONTA" as const, resumo: null, parcelas: [] };
  if (!verRestritos && contas.some((c) => c.restritoMaster))
    return { situacao: "RESTRITA" as const, resumo: null, parcelas: [] };
  const parcelas = contas.map((c) => paraParcela(c, fuso));
  const resumo = resumirGrupo(parcelas);
  const situacao: SituacaoFinanceiraDaNota =
    resumo.canceladas === resumo.quantidade
      ? "CANCELADA"
      : resumo.abertoCentavos <= 0
        ? "PAGA"
        : resumo.pagoCentavos > 0
          ? "PARCIAL"
          : "ABERTA";
  return { situacao, resumo, parcelas };
}

/** As notas lançadas no Estoque desta unidade, com a situação financeira. */
export async function listarNotasDeEntrada(ctx: ContextoSessao) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) => {
    const fuso = await fusoDaUnidade(tx, unidadeId);
    const hoje = diaNoFuso(new Date(), fuso);
    const [notas, total, pessoas] = await Promise.all([
      tx.notaEntrada.findMany({
        where: { unidadeId, status: "LANCADA" },
        orderBy: [{ recebidaEm: "desc" }, { id: "desc" }],
        take: 100,
        include: {
          fornecedor: {
            select: {
              id: true,
              nome: true,
              documento: true,
              condicaoPagamento: true,
            },
          },
          localDestino: { select: { nome: true } },
          _count: { select: { itens: true } },
        },
      }),
      tx.notaEntrada.count({ where: { unidadeId, status: "LANCADA" } }),
      tx.pessoaFinanceira.findMany({
        where: {
          organizacaoId: ctx.organizacao.id,
          unidadeId,
          ativa: true,
        },
        select: {
          id: true,
          nome: true,
          documento: true,
          prazoDias: true,
          categoriaId: true,
          operacaoPadrao: true,
        },
      }),
    ]);
    const contas = await contasDasNotas(
      tx,
      unidadeId,
      notas.map((n) => n.id),
    );
    return {
      hoje,
      total,
      notas: notas.map((n) => {
        const documento = soDigitos(n.fornecedor.documento);
        // A pessoa financeira do fornecedor: pelo documento; sem documento,
        // pelo nome — e só quando o nome aponta para uma pessoa só.
        const porDocumento = documento
          ? pessoas.filter((p) => soDigitos(p.documento) === documento)
          : [];
        const porNome = pessoas.filter(
          (p) =>
            p.nome.trim().toLowerCase() ===
            n.fornecedor.nome.trim().toLowerCase(),
        );
        const pessoa =
          porDocumento.length === 1
            ? porDocumento[0]
            : porNome.length === 1
              ? porNome[0]
              : null;
        const recebida = diaDoVencimento(n.recebidaEm, fuso);
        const prazo =
          pessoa?.prazoDias ??
          diasDaCondicao(n.fornecedor.condicaoPagamento) ??
          0;
        const financeiro = situacaoDe(contas.get(n.id), fuso, ctx.ehDiretor);
        return {
          id: n.id,
          numero: n.numero,
          serie: n.serie,
          fornecedor: n.fornecedor.nome,
          recebidaEm: recebida,
          local: n.localDestino?.nome ?? null,
          itens: n._count.itens,
          valorCentavos: Number(centavos(n.valorTotal)),
          ...financeiro,
          primeiraContaId:
            financeiro.situacao === "RESTRITA"
              ? null
              : (contas.get(n.id)?.[0]?.id ?? null),
          sugestao: {
            pessoaId: pessoa?.id ?? null,
            categoriaId:
              pessoa?.operacaoPadrao === "PAGAR" ? pessoa.categoriaId : null,
            prazoDias: prazo,
            vencimento: somarDias(recebida, prazo),
            origemDoPrazo: pessoa
              ? ("pessoa" as const)
              : diasDaCondicao(n.fornecedor.condicaoPagamento) !== null
                ? ("fornecedor" as const)
                : ("nenhum" as const),
          },
        };
      }),
      podeLancar: pode(ctx, "financeiro.lancar"),
    };
  });
}

export type NotasDeEntrada = Awaited<ReturnType<typeof listarNotasDeEntrada>>;

/**
 * O RASTREIO de uma compra: do documento ao pagamento, somente leitura.
 * Documento → itens e custos → onde entrou no estoque → parcelas → baixas →
 * quem lançou → histórico.
 */
export async function rastrearCompra(ctx: ContextoSessao, notaId: string) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) => {
    const fuso = await fusoDaUnidade(tx, unidadeId);
    const nota = await tx.notaEntrada.findFirst({
      where: { id: notaId, unidadeId },
      include: {
        fornecedor: { select: { nome: true, documento: true } },
        localDestino: { select: { nome: true } },
        itens: {
          orderBy: { id: "asc" },
          include: {
            insumo: { select: { nome: true, unidadeMedida: true } },
            embalagem: { select: { nome: true } },
          },
        },
      },
    });
    if (!nota) return null;
    const contas = (await contasDasNotas(tx, unidadeId, [nota.id])).get(
      nota.id,
    );
    const financeiro = situacaoDe(contas, fuso, ctx.ehDiretor);
    const visiveis = financeiro.situacao === "RESTRITA" ? [] : (contas ?? []);
    const baixas = visiveis.flatMap((c) =>
      c.baixas.map((b) => ({ ...b, parcela: c.parcela })),
    );
    const idsDeUsuario = [
      nota.registradaPorId,
      ...visiveis.map((c) => c.criadoPorId),
      ...baixas.flatMap((b) => [b.criadoPorId, b.estornadoPorId]),
    ].filter((id): id is string => !!id);
    const [usuarios, auditoria] = await Promise.all([
      tx.usuario.findMany({
        where: { id: { in: idsDeUsuario } },
        select: { id: true, nome: true },
      }),
      tx.auditoria.findMany({
        where: {
          organizacaoId: ctx.organizacao.id,
          OR: [
            { entidade: "NotaEntrada", entidadeId: nota.id },
            {
              entidade: "Lancamento",
              entidadeId: { in: visiveis.map((c) => c.id) },
            },
            {
              entidade: "BaixaFinanceira",
              entidadeId: { in: baixas.map((b) => b.id) },
            },
          ],
        },
        orderBy: { quando: "asc" },
        take: 200,
        select: {
          id: true,
          entidade: true,
          entidadeId: true,
          acao: true,
          quando: true,
          valoresDepois: true,
          usuario: { select: { nome: true } },
        },
      }),
    ]);
    const nome = (id: string | null) =>
      usuarios.find((u) => u.id === id)?.nome ?? null;
    const parcelaDe = new Map(visiveis.map((c) => [c.id, c.parcela]));
    const parcelaDaBaixa = new Map(baixas.map((b) => [b.id, b.parcela]));
    const rotuloDaParcela = (p: number | null | undefined) =>
      p ? ` da parcela ${p}` : "";

    // O histórico junta o que a nota guarda de si (criada, lançada) com a
    // trilha de auditoria do Financeiro (contas e baixas).
    const historico: { quando: Date; texto: string; quem: string | null }[] = [
      {
        quando: nota.criadoEm,
        texto: "Nota registrada no Estoque",
        quem: nome(nota.registradaPorId),
      },
      ...(nota.lancadaEm
        ? [
            {
              quando: nota.lancadaEm,
              texto: "Nota lançada: a mercadoria entrou no estoque",
              quem: nome(nota.registradaPorId),
            },
          ]
        : []),
      ...(nota.canceladaEm
        ? [
            {
              quando: nota.canceladaEm,
              texto: "Nota cancelada no Estoque",
              quem: null,
            },
          ]
        : []),
      ...auditoria.map((a) => {
        const depois = (a.valoresDepois ?? {}) as Record<string, unknown>;
        let texto = `${a.entidade}: ${a.acao.toLowerCase()}`;
        if (a.entidade === "Lancamento")
          texto =
            a.acao === "CRIOU"
              ? `Conta a pagar${rotuloDaParcela(parcelaDe.get(a.entidadeId))} criada`
              : depois.status === "CANCELADO"
                ? `Conta a pagar${rotuloDaParcela(parcelaDe.get(a.entidadeId))} cancelada`
                : `Conta a pagar${rotuloDaParcela(parcelaDe.get(a.entidadeId))} alterada`;
        if (a.entidade === "BaixaFinanceira")
          texto =
            a.acao === "CRIOU"
              ? `Baixa${rotuloDaParcela(parcelaDaBaixa.get(a.entidadeId))} registrada`
              : `Baixa${rotuloDaParcela(parcelaDaBaixa.get(a.entidadeId))} estornada`;
        if (a.entidade === "NotaEntrada")
          texto = `Nota ${a.acao === "CRIOU" ? "criada" : "alterada"} (auditoria)`;
        return { quando: a.quando, texto, quem: a.usuario?.nome ?? null };
      }),
    ].sort((a, b) => a.quando.getTime() - b.quando.getTime());

    return {
      fuso,
      hoje: diaNoFuso(new Date(), fuso),
      nota: {
        id: nota.id,
        numero: nota.numero,
        serie: nota.serie,
        chaveAcesso: nota.chaveAcesso,
        status: nota.status,
        fornecedor: nota.fornecedor.nome,
        documento: nota.fornecedor.documento,
        emitidaEm: nota.emitidaEm
          ? diaDoVencimento(nota.emitidaEm, fuso)
          : null,
        recebidaEm: diaDoVencimento(nota.recebidaEm, fuso),
        lancadaEm: nota.lancadaEm,
        local: nota.localDestino?.nome ?? null,
        valorCentavos: Number(centavos(nota.valorTotal)),
        observacao: nota.observacao,
        registradaPor: nome(nota.registradaPorId),
      },
      itens: nota.itens.map((i) => ({
        id: i.id,
        insumo: i.insumo.nome,
        unidade: i.insumo.unidadeMedida,
        embalagem: i.embalagem?.nome ?? null,
        quantidadeNota: String(i.quantidadeNota),
        quantidade: String(i.quantidade),
        valorUnitario: String(i.valorUnitario),
        valorCentavos: Number(centavos(i.valorTotal)),
      })),
      ...financeiro,
      contas: visiveis.map((c, i) => ({
        ...financeiro.parcelas[i],
        totalParcelas: c.totalParcelas,
        descricao: c.descricao,
        empresa: c.empresa?.nome ?? null,
        pessoa: c.pessoa?.nome ?? null,
        categoria: c.categoria?.nome ?? null,
        competencia: c.competencia
          ? c.competencia.toISOString().slice(0, 10)
          : null,
        composeDre: c.composeDre,
        criadaPor: nome(c.criadoPorId),
        criadaEm: c.criadoEm,
      })),
      baixas: baixas.map((b) => ({
        id: b.id,
        lancamentoId: b.lancamentoId,
        parcela: b.parcela,
        dia: b.dataPagamento.toISOString().slice(0, 10),
        conta: b.conta.nome,
        centavos: Number(centavos(b.valor)),
        tipoPagamento: b.tipoPagamento,
        origem: b.origem,
        por: nome(b.criadoPorId),
        estornadaEm: b.estornadoEm,
        estornadaPor: nome(b.estornadoPorId),
      })),
      historico,
    };
  });
}

export type RastreioDaCompra = NonNullable<
  Awaited<ReturnType<typeof rastrearCompra>>
>;
