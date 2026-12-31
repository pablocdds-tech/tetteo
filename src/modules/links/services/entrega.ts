import { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import {
  ENTREGA_INICIAL,
  NIVEIS,
  validarFaixas,
  type Entrega,
  type Nivel,
} from "../pagina/entrega";
import { conteudoDePartida } from "./conteudo";
import { ErroLinks, exigirEscopo } from "./escopo";

/**
 * O tempo de entrega não passa por rascunho: quem está na correria do salão
 * toca e o cliente vê. Por isso tem permissão própria, separada do conteúdo.
 */
export async function consultarEntrega(ctx: ContextoSessao): Promise<Entrega> {
  const escopo = await exigirEscopo(ctx);
  const p = await db.linksPagina.findUnique({
    where: { organizacaoId_unidadeId: escopo },
    select: { entrega: true },
  });
  return (p?.entrega as Entrega | null) ?? ENTREGA_INICIAL;
}

async function mudar(
  ctx: ContextoSessao,
  novo: (atual: Entrega) => Entrega,
): Promise<Entrega> {
  const escopo = await exigirEscopo(ctx, "links.entrega");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links-entrega:${escopo.organizacaoId}:${escopo.unidadeId}`},0))`;
    const antes = await tx.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
      select: { entrega: true },
    });
    const entrega = novo((antes?.entrega as Entrega | null) ?? ENTREGA_INICIAL);
    const json = JSON.parse(JSON.stringify(entrega)) as Prisma.InputJsonObject;
    const { id } = await tx.linksPagina.upsert({
      where: { organizacaoId_unidadeId: escopo },
      create: {
        ...escopo,
        conteudo: JSON.parse(
          JSON.stringify(conteudoDePartida(ctx)),
        ) as Prisma.InputJsonObject,
        entrega: json,
      },
      update: { entrega: json },
      select: { id: true },
    });
    await tx.auditoria.create({
      data: {
        ...escopo,
        usuarioId: ctx.usuario.id,
        entidade: "LinksPagina",
        entidadeId: id,
        acao: "ALTEROU",
        valoresAntes: antes?.entrega ? { entrega: antes.entrega } : undefined,
        valoresDepois: { entrega: json },
      },
    });
    return entrega;
  });
}

export function escolherEntrega(
  ctx: ContextoSessao,
  nivel: string,
  agora = new Date(),
) {
  const valido = [...NIVEIS, "pausada" as const].find((n) => n === nivel);
  if (!valido) throw new ErroLinks("Escolha como a entrega está.");
  return mudar(ctx, (e) => ({
    ...e,
    // Escolher já é querer mostrar: senão a pessoa toca e nada aparece.
    mostrar: true,
    agora: { nivel: valido, em: agora.toISOString(), por: ctx.usuario.nome },
  }));
}

export function configurarEntrega(
  ctx: ContextoSessao,
  dados: Pick<Entrega, "mostrar"> & {
    faixas: Record<Nivel, { de: number; ate: number }>;
  },
) {
  const erro = validarFaixas(dados.faixas);
  if (erro) throw new ErroLinks(erro);
  return mudar(ctx, (e) => ({ ...e, ...dados }));
}
