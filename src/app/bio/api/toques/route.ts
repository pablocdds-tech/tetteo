import { contarToque } from "@/modules/links/services/publico";
import { lerEnvio, passouDoLimite } from "../../entrada";

/** POST /api/toques — soma um ao dia. Não lê nem guarda quem tocou. */
export async function POST(request: Request) {
  const envio = await lerEnvio(request);
  if ("status" in envio) return new Response(null, { status: envio.status });
  if (passouDoLimite("tocar", request.headers))
    return new Response(null, { status: 429 });
  const contou = await contarToque(envio.corpo.evento);
  return new Response(null, { status: contou ? 204 : 422 });
}
