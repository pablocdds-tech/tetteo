import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";

export type EscopoLinks = { organizacaoId: string; unidadeId: string };

/** Recusa conhecida: a mensagem vai para a tela como está. */
export class ErroLinks extends Error {
  readonly motivos: string[];
  constructor(...motivos: string[]) {
    super(motivos[0]);
    this.name = "ErroLinks";
    this.motivos = motivos;
  }
}

export type PermissaoLinks =
  | "links.ver"
  | "links.editar"
  | "links.entrega"
  | "links.reservas"
  | "links.candidaturas";

export async function exigirEscopo(
  ctx: ContextoSessao,
  permissao: PermissaoLinks = "links.ver",
): Promise<EscopoLinks> {
  if (!pode(ctx, "links.ver") || !pode(ctx, permissao))
    throw new SemPermissao("acessar a página de links");
  const unidade = ctx.unidadeAtiva;
  if (!unidade) throw new ExigeUnidade();
  if (!ctx.unidadesVisiveis.some((u) => u.id === unidade.id))
    throw new SemPermissao("acessar esta unidade");
  const existe = await db.unidade.count({
    where: {
      id: unidade.id,
      organizacaoId: ctx.organizacao.id,
      ativa: true,
      excluidoEm: null,
    },
  });
  if (!existe) throw new SemPermissao("acessar esta unidade");
  return { organizacaoId: ctx.organizacao.id, unidadeId: unidade.id };
}
