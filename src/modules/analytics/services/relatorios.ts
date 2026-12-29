import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { lancamentosCobertos } from "@/lib/cobertura-lancamentos";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";
import {
  agregarProdutos,
  agregarStatus,
  filtrar,
  opcoes,
  periodoRelatorio,
  resumirRelatorio,
  type Filtros,
  type Secao,
} from "../schemas/relatorios";
import { escopoVendas } from "../schemas/vendas";

export async function consultarRelatorio(
  contexto: ContextoSessao,
  secao: Secao,
  de: string,
  ate: string,
  filtros: Filtros,
) {
  if (!pode(contexto, "analytics.ver"))
    throw new SemPermissao("ver relatórios");
  periodoRelatorio(de, ate);
  const escopo = escopoVendas(contexto);
  const [vinculos, todas] = await db.$transaction(
    [
      db.saiposVinculo.findMany({
        where: { ...escopo, excluidoEm: null },
        select: { coberturaDesde: true, cursor: true },
      }),
      db.saiposVenda.findMany({
        where: {
          ...escopo,
          excluidoEm: null,
          dataTurno: { gte: de, lte: ate },
        },
        select: {
          totalCentavos: true,
          cancelada: true,
          modalidade: true,
          origem: true,
          itensSaipos: secao === "produtos",
          historicoSaipos: secao === "delivery" || secao === "valores",
          complemento: {
            select: {
              turnoNome: true,
              descontoCentavos: true,
              acrescimoCentavos: true,
              entregaCentavos: true,
              servicoCentavos: true,
              entregaPor: true,
              bairro: true,
              entregadorId: true,
              entregadorNome: true,
              mesaId: true,
              comandaId: true,
              clientesMesa: true,
              qtdPagamentos: true,
              diferencaPagamentos: true,
              blocosRecusados: true,
              pagamentos: { select: { forma: true, valorCentavos: true } },
              transacoes: {
                select: {
                  tipo: true,
                  valorCentavos: true,
                  aprovada: true,
                  cancelada: true,
                },
              },
            },
          },
        },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  const linhas = filtrar(todas, filtros);
  return {
    ...resumirRelatorio(linhas),
    opcoes: opcoes(todas),
    produtos: agregarProdutos(
      linhas.map((l) => ({
        cancelada: l.cancelada,
        itensSaipos: l.itensSaipos ?? null,
      })),
    ),
    historico: agregarStatus(
      linhas
        .filter((l) => secao !== "delivery" || l.modalidade === 1)
        .map((l) => ({ historicoSaipos: l.historicoSaipos ?? null })),
    ),
    incompleto:
      !vinculos.length ||
      vinculos.length !== escopo.unidadeId.in.length ||
      vinculos.some(
        (v) =>
          !v.coberturaDesde ||
          v.coberturaDesde > de ||
          !v.cursor ||
          v.cursor.slice(0, 10) < ate,
      ),
  };
}

export const podeVerLancamentos = (contexto: ContextoSessao) =>
  pode(contexto, "analytics.ver") && pode(contexto, "financeiro.ver");

export async function consultarLancamentos(
  contexto: ContextoSessao,
  de: string,
  ate: string,
) {
  if (!podeVerLancamentos(contexto))
    throw new SemPermissao("ver lançamentos financeiros");
  periodoRelatorio(de, ate);
  const escopo = escopoVendas(contexto);
  const where = {
    ...escopo,
    vencimento: { gte: de, lte: ate },
  };
  const [grupos, linhas, total, vinculos, concluidos] = await db.$transaction([
    db.saiposLancamento.groupBy({
      by: ["categoria", "pago"],
      where,
      orderBy: { categoria: "asc" },
      _count: { _all: true },
      _sum: { valorInformado: true },
    }),
    db.saiposLancamento.findMany({
      where,
      orderBy: [{ vencimento: "desc" }, { id: "asc" }],
      take: 200,
    }),
    db.saiposLancamento.count({ where }),
    db.saiposVinculo.findMany({
      where: { ...escopo, excluidoEm: null },
      select: { unidadeId: true, relatoriosCursor: true },
    }),
    db.saiposPeriodo.findMany({
      where: { ...escopo, tipo: "FINANCEIRO", estado: "CONCLUIDO" },
      select: { unidadeId: true, de: true, ate: true },
    }),
  ]);
  return {
    total,
    incompleto:
      !vinculos.length ||
      vinculos.length !== escopo.unidadeId.in.length ||
      vinculos.some(
        (v) =>
          !lancamentosCobertos(
            de,
            ate,
            v.relatoriosCursor,
            concluidos.filter((p) => p.unidadeId === v.unidadeId),
          ),
      ),
    grupos: grupos.map((g) => ({
      categoria: g.categoria ?? "Sem categoria",
      pago: g.pago,
      quantidade: (g._count as { _all: number })._all,
      valor: Number(g._sum?.valorInformado ?? 0),
    })),
    linhas: linhas.map((l) => ({
      id: l.id,
      vencimento: l.vencimento,
      descricao: l.descricao ?? "Sem descrição",
      categoria: l.categoria ?? "Sem categoria",
      fornecedor: l.fornecedor,
      pago: l.pago,
      conciliado: l.conciliado,
      valor: Number(l.valorInformado),
    })),
  };
}

export async function consultarSincronizacao(contexto: ContextoSessao) {
  if (!pode(contexto, "analytics.ver"))
    throw new SemPermissao("ver a sincronização");
  const escopo = escopoVendas(contexto);
  const [vinculos, historicos, recentes] = await Promise.all([
    db.saiposVinculo.findMany({
      where: { ...escopo, excluidoEm: null },
      select: {
        id: true,
        unidadeId: true,
        unidade: { select: { nome: true } },
        habilitado: true,
        cursor: true,
        coberturaDesde: true,
        ultimaTentativaEm: true,
        ultimoSucessoEm: true,
        ultimaQuantidade: true,
        ultimoErro: true,
        detalhesSucessoEm: true,
        detalhesErro: true,
        relatoriosTentativaEm: true,
        relatoriosSucessoEm: true,
        relatoriosPausaAte: true,
      },
    }),
    db.saiposPeriodo.findMany({
      where: { ...escopo, origem: "HISTORICO" },
      orderBy: [{ ate: "desc" }, { tipo: "desc" }],
      take: 500,
    }),
    db.saiposPeriodo.findMany({
      where: { ...escopo, origem: "RECENTE" },
      orderBy: [{ ate: "desc" }, { tipo: "desc" }],
      distinct: ["unidadeId", "tipo"],
    }),
  ]);
  return { vinculos, historicos, recentes };
}
