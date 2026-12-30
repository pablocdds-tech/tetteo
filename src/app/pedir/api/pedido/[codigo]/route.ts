import { acompanharPedidoOnline } from "@/modules/pdv/services/pedidos-online";
import { passouDoLimite } from "../../../freio";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

/** GET /api/pedido/<código>: o andamento, para quem tem o link. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ codigo: string }> },
) {
  if (passouDoLimite("acompanhar", request.headers))
    return Response.json({}, { status: 429, headers: SEM_CACHE });
  const pedido = await acompanharPedidoOnline((await params).codigo);
  return Response.json(pedido ?? {}, {
    status: pedido ? 200 : 404,
    headers: SEM_CACHE,
  });
}
