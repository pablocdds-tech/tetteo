import { obterContexto, pode } from "@/core/sessao/contexto";
import { contarPedidosOnline } from "@/modules/pdv/services/pedidos-online";

/** GET: quantos pedidos esperam a equipe. Só a contagem, para o aviso do PDV. */
export async function GET() {
  const ctx = await obterContexto();
  const cabecalhos = { "Cache-Control": "no-store" };
  if (!ctx) return new Response(null, { status: 401, headers: cabecalhos });
  if (!pode(ctx, "pdv.vender") || !ctx.unidadeAtiva)
    return new Response(null, { status: 403, headers: cabecalhos });
  return Response.json(await contarPedidosOnline(ctx), { headers: cabecalhos });
}
