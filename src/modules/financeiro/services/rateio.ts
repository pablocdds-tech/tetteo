/**
 * Regras de rateio contábil — cadastro e consulta.
 *
 * A matemática está em [schemas/rateio.ts] (função pura e Zod). Aqui só
 * cuida do banco: escopo por organização e unidade, auditoria, e a
 * substituição das linhas na edição (apagar as antigas e gravar as novas
 * dentro da mesma transação, para um rateio ficar completo ou inteiro
 * desfeito, nunca pela metade).
 *
 * ---------------------------------------------------------------------------
 * RLS + CENTROS DE CUSTO.
 *
 * `centro_custo_financeiro` tem RLS forçado pela migration
 * 20261030223000_financeiro_inter: cada select precisa de
 * `tetteo.financeiro_organizacao` e `tetteo.financeiro_unidade` setados
 * na transação, ou o banco devolve vazio sem erro. `transacaoFinanceira`
 * em [./integrado.ts] estabelece esse escopo; toda leitura/escrita que
 * envolve centros ou regras passa por ela.
 * ---------------------------------------------------------------------------
 */

import { Prisma } from "@prisma/client";

import { type ContextoSessao } from "@/core/sessao/nucleo";

import { regraDeRateio, type RegraDeRateio } from "../schemas/rateio";
import { transacaoFinanceira } from "./integrado";

type Cliente = Prisma.TransactionClient;

async function auditar(
  tx: Cliente,
  ctx: ContextoSessao,
  entidade: string,
  id: string,
  antes: unknown,
  depois: unknown,
) {
  await tx.auditoria.create({
    data: {
      organizacaoId: ctx.organizacao.id,
      unidadeId: ctx.unidadeAtiva!.id,
      usuarioId: ctx.usuario.id,
      entidade,
      entidadeId: id,
      acao: antes ? "ALTEROU" : "CRIOU",
      valoresAntes: antes
        ? (JSON.parse(JSON.stringify(antes)) as Prisma.InputJsonValue)
        : undefined,
      valoresDepois: JSON.parse(
        JSON.stringify(depois),
      ) as Prisma.InputJsonValue,
    },
  });
}

export async function listarRegrasDeRateio(ctx: ContextoSessao) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) =>
    tx.regraDeRateio.findMany({
      where: { unidadeId, organizacaoId: ctx.organizacao.id },
      orderBy: [{ ativa: "desc" }, { nome: "asc" }],
      include: {
        linhas: {
          orderBy: { ordem: "asc" },
          include: { centroCusto: { select: { id: true, nome: true } } },
        },
      },
    }),
  );
}

/** Os centros ativos da unidade — para popular selects do cadastro da regra. */
export async function listarCentrosAtivosParaRateio(ctx: ContextoSessao) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) =>
    tx.centroCustoFinanceiro.findMany({
      where: {
        unidadeId,
        organizacaoId: ctx.organizacao.id,
        ativo: true,
      },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true },
    }),
  );
}

/**
 * Cria ou edita uma regra. As linhas são substituídas por inteiro na edição
 * — mesclar por id seria um convite a regras parcialmente mudadas e a soma
 * das linhas deixando de dar 100% num estado intermediário.
 *
 * Toda a operação acontece dentro de `transacaoFinanceira`, que estabelece
 * o escopo RLS: a checagem dos centros usados na regra precisa desse
 * escopo para enxergar qualquer coisa — fora dele o banco devolve lista
 * vazia e a regra seria sempre rejeitada por "centro inativo".
 */
export async function salvarRegraDeRateio(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const dados: RegraDeRateio = regraDeRateio.parse(entrada);
  return transacaoFinanceira(
    ctx,
    "financeiro.lancar",
    async (tx, unidadeId) => {
      // Centros usados pela regra, filtrados por unidade + ativo, já sob
      // o escopo RLS aberto por `transacaoFinanceira`.
      const centros = await tx.centroCustoFinanceiro.findMany({
        where: {
          unidadeId,
          organizacaoId: ctx.organizacao.id,
          ativo: true,
          id: { in: dados.linhas.map((l) => l.centroCustoId) },
        },
        select: { id: true },
      });
      if (centros.length !== dados.linhas.length) {
        throw new Error(
          "Um dos centros de custo da regra não está mais ativo. Atualize a página.",
        );
      }

      const antes = dados.id
        ? await tx.regraDeRateio.findFirst({
            where: {
              id: dados.id,
              unidadeId,
              organizacaoId: ctx.organizacao.id,
            },
            include: { linhas: true },
          })
        : null;

      if (dados.id && !antes)
        throw new Error("Regra de rateio não encontrada nesta unidade.");

      const base = {
        nome: dados.nome,
        ativa: dados.ativa,
      };

      const regra = antes
        ? await tx.regraDeRateio.update({
            where: { id: antes.id },
            data: base,
          })
        : await tx.regraDeRateio.create({
            data: {
              ...base,
              organizacaoId: ctx.organizacao.id,
              unidadeId,
            },
          });

      // Substituição total das linhas.
      if (antes) {
        await tx.linhaDeRateio.deleteMany({
          where: { regraId: regra.id, unidadeId },
        });
      }

      await tx.linhaDeRateio.createMany({
        data: dados.linhas.map((linha, ordem) => ({
          regraId: regra.id,
          unidadeId,
          centroCustoId: linha.centroCustoId,
          pontosBase: linha.pontosBase,
          ordem,
        })),
      });

      const depois = await tx.regraDeRateio.findUnique({
        where: { id: regra.id },
        include: { linhas: { orderBy: { ordem: "asc" } } },
      });

      await auditar(tx, ctx, "RegraDeRateio", regra.id, antes, depois);
      return depois!;
    },
  );
}

/**
 * Desativa (soft delete). A regra fica no banco para o histórico dos
 * lançamentos que ainda apontam para ela. Só some das listas de novas
 * atribuições.
 */
export async function desativarRegraDeRateio(ctx: ContextoSessao, id: string) {
  return transacaoFinanceira(
    ctx,
    "financeiro.lancar",
    async (tx, unidadeId) => {
      const antes = await tx.regraDeRateio.findFirst({
        where: {
          id,
          unidadeId,
          organizacaoId: ctx.organizacao.id,
        },
      });
      if (!antes) throw new Error("Regra de rateio não encontrada.");
      if (!antes.ativa) return antes;

      const depois = await tx.regraDeRateio.update({
        where: { id },
        data: { ativa: false },
      });
      await auditar(tx, ctx, "RegraDeRateio", id, antes, depois);
      return depois;
    },
  );
}
