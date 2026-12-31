import { contarToque } from "@/modules/links/services/publico";
import { lerEnvio, passouDoLimite } from "../../entrada";

/** POST /api/toques — soma um ao dia. Guarda o grupo de onde a visita veio, nunca quem tocou. */
export async function POST(request: Request) {
  const envio = await lerEnvio(request);
  if ("status" in envio) return new Response(null, { status: envio.status });
  if (passouDoLimite("tocar", request.headers))
    return new Response(null, { status: 429 });
  const contou = await contarToque(envio.corpo.evento, new Date(), {
    origem: envio.corpo.origem,
    item: envio.corpo.item,
  });
  return new Response(null, { status: contou ? 204 : 422 });
}
