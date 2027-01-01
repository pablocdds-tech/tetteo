import { contarAplicativosDaEquipe } from "@/app/api/opendelivery/_costura/painel";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { contarPedidosOnline } from "@/modules/pdv/services/pedidos-online";

/**
 * GET: quantos pedidos esperam a equipe. Só a contagem, para o aviso do PDV.
 * Soma os do cardápio próprio com os de aplicativos (Open Delivery) que
 * precisam de uma decisão; `publicada` liga o aviso de "sem resposta" também
 * para quem só recebe por aplicativo.
 */
export async function GET() {
  const ctx = await obterContexto();
  const cabecalhos = { "Cache-Control": "no-store" };
  if (!ctx) return new Response(null, { status: 401, headers: cabecalhos });
  if (!pode(ctx, "pdv.vender") || !ctx.unidadeAtiva)
    return new Response(null, { status: 403, headers: cabecalhos });
  const online = await contarPedidosOnline(ctx);
  // `contarPedidosOnline` já conferiu a permissão e a unidade da sessão.
  const aplicativos = await contarAplicativosDaEquipe({
    organizacaoId: ctx.organizacao.id,
    unidadeId: ctx.unidadeAtiva.id,
  });
  return Response.json(
    {
      novos: online.novos + aplicativos.esperando,
      publicada: online.publicada || aplicativos.ligado,
    },
    { headers: cabecalhos },
  );
}
