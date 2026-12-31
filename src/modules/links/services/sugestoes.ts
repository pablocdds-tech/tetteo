import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { relogioLocal } from "../pagina/horarios";
import { ErroLinks, exigirEscopo } from "./escopo";

export async function listarSugestoes(ctx: ContextoSessao, arquivadas = false) {
  const escopo = await exigirEscopo(ctx);
  return db.linksSugestao.findMany({
    where: { ...escopo, arquivadaEm: arquivadas ? { not: null } : null },
    orderBy: { criadoEm: "desc" },
    take: 200,
    select: { id: true, nome: true, texto: true, criadoEm: true },
  });
}

export async function arquivarSugestao(
  ctx: ContextoSessao,
  id: string,
  arquivar: boolean,
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const { count } = await db.linksSugestao.updateMany({
    where: { ...escopo, id },
    data: {
      arquivadaEm: arquivar ? new Date() : null,
      arquivadaPor: arquivar ? ctx.usuario.nome : null,
    },
  });
  if (!count) throw new ErroLinks("Esta sugestão não existe mais.");
}

/** Visitas e toques dos últimos sete dias, hoje incluído. */
export async function resumoDeVisitas(ctx: ContextoSessao, agora = new Date()) {
  const escopo = await exigirEscopo(ctx);
  const desde = relogioLocal(
    new Date(agora.getTime() - 6 * 86_400_000),
    "America/Fortaleza",
  ).data;
  const somas = await db.linksContagem.groupBy({
    by: ["evento"],
    where: { ...escopo, dia: { gte: desde } },
    _sum: { total: true },
  });
  const de = (evento: string) =>
    somas.find((s) => s.evento === evento)?._sum.total ?? 0;
  return {
    visitas: de("page_view"),
    pedidos: de("order_click"),
    whatsapp: de("whatsapp_click"),
    mapa: de("maps_click"),
    vitrine: de("highlight_click"),
    botoes: de("link_click"),
  };
}
