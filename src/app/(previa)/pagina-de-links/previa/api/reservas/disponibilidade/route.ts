import { obterContexto, pode } from "@/core/sessao/contexto";
import { consultarConteudo } from "@/modules/links/services/conteudo";
import { horariosLivres } from "@/modules/links/services/reservas";

/** Os horários na prévia seguem as regras do rascunho, com a sessão da equipe. */
export async function GET(request: Request) {
  const ctx = await obterContexto();
  if (!ctx?.unidadeAtiva || !pode(ctx, "links.ver"))
    return Response.json({ horarios: [] }, { status: 404 });
  const q = new URL(request.url).searchParams;
  const { cfg } = await consultarConteudo(ctx);
  const horarios = await horariosLivres(
    {
      cfg,
      organizacaoId: ctx.organizacao.id,
      unidadeId: ctx.unidadeAtiva.id,
    },
    {
      lojaId: q.get("loja") ?? "",
      data: q.get("data") ?? "",
      pessoas: Number(q.get("pessoas")),
      ambiente: q.get("ambiente") || undefined,
    },
  );
  return Response.json(
    { horarios: horarios ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
