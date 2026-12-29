/**
 * Regras de rateio contábil — cadastro e consulta.
 *
 * A matemática está em [schemas/rateio.ts] (função pura e Zod). Aqui só
 * cuida do banco: escopo por organização e unidade, auditoria, e a
 * substituição das linhas na edição (apagar as antigas e gravar as novas
 * dentro da mesma transação, para um rateio ficar completo ou inteiro
 * desfeito, nunca pela metade).
 */

import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";

import { regraDeRateio, type RegraDeRateio } from "../schemas/rateio";

type Cliente = Prisma.TransactionClient;

async function escopo(ctx: ContextoSessao, editar = false, tx: Cliente = db) {
  if (!pode(ctx, editar ? "financeiro.lancar" : "financeiro.ver"))
    throw new SemPermissao(
      editar ? "alterar regras de rateio" : "ver o financeiro",
    );
  if (!ctx.unidadeAtiva) throw new ExigeUnidade();
  if (!ctx.unidadesVisiveis.some((u) => u.id === ctx.unidadeAtiva!.id))
    throw new SemPermissao("acessar esta unidade");
  const unidade = await tx.unidade.findFirst({
    where: {
      id: ctx.unidadeAtiva.id,
      organizacaoId: ctx.organizacao.id,
    },
  });
  if (!unidade) throw new SemPermissao("acessar esta unidade");
  return unidade;
}

async function transacao<T>(operacao: (tx: Cliente) => Promise<T>): Promise<T> {
  for (let tentativa = 0; ; tentativa += 1) {
    try {
      return await db.$transaction(operacao, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (erro) {
      if (
        tentativa < 3 &&
        erro instanceof Prisma.PrismaClientKnownRequestError &&
        erro.code === "P2034"
      )
        continue;
      throw erro;
    }
  }
}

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
  const unidade = await escopo(ctx);
  return db.regraDeRateio.findMany({
    where: { unidadeId: unidade.id, organizacaoId: ctx.organizacao.id },
    orderBy: [{ ativa: "desc" }, { nome: "asc" }],
    include: {
      linhas: {
        orderBy: { ordem: "asc" },
        include: { centroCusto: { select: { id: true, nome: true } } },
      },
    },
  });
}

/** Os centros ativos da unidade — para popular selects do cadastro da regra. */
export async function listarCentrosAtivosParaRateio(ctx: ContextoSessao) {
  const unidade = await escopo(ctx);
  return db.centroCustoFinanceiro.findMany({
    where: {
      unidadeId: unidade.id,
      organizacaoId: ctx.organizacao.id,
      ativo: true,
    },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true },
  });
}

/**
 * Cria ou edita uma regra. As linhas são substituídas por inteiro na edição
 * — mesclar por id seria um convite a regras parcialmente mudadas e a soma
 * das linhas deixando de dar 100% num estado intermediário.
 */
export async function salvarRegraDeRateio(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const dados: RegraDeRateio = regraDeRateio.parse(entrada);
  const unidade = await escopo(ctx, true);

  // Checa que todos os centros existem na unidade e estão ativos, antes de
  // abrir a transação (erro na transação invalida o Serializable retry).
  const centros = await db.centroCustoFinanceiro.findMany({
    where: {
      unidadeId: unidade.id,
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

  return transacao(async (tx) => {
    const antes = dados.id
      ? await tx.regraDeRateio.findFirst({
          where: {
            id: dados.id,
            unidadeId: unidade.id,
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
            unidadeId: unidade.id,
          },
        });

    // Substituição total das linhas.
    if (antes) {
      await tx.linhaDeRateio.deleteMany({
        where: { regraId: regra.id, unidadeId: unidade.id },
      });
    }

    await tx.linhaDeRateio.createMany({
      data: dados.linhas.map((linha, ordem) => ({
        regraId: regra.id,
        unidadeId: unidade.id,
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
  });
}

/**
 * Desativa (soft delete). A regra fica no banco para o histórico dos
 * lançamentos que ainda apontam para ela. Só some das listas de novas
 * atribuições.
 */
export async function desativarRegraDeRateio(ctx: ContextoSessao, id: string) {
  const unidade = await escopo(ctx, true);
  return transacao(async (tx) => {
    const antes = await tx.regraDeRateio.findFirst({
      where: {
        id,
        unidadeId: unidade.id,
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
  });
}
