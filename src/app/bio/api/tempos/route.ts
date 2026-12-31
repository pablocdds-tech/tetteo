import {
  entregaDaPagina,
  paginaNoAr,
  temposDaPagina,
} from "@/modules/links/services/publico";
import { passouDoLimite } from "../../entrada";

/** GET /api/tempos — as médias medidas e o tempo de entrega escolhido pela equipe. */
export async function GET(request: Request) {
  if (passouDoLimite("medir", request.headers))
    return new Response(null, { status: 429 });
  const pagina = await paginaNoAr();
  return Response.json(
    {
      lojas: pagina ? await temposDaPagina(pagina, pagina.cfg) : {},
      entrega: pagina && entregaDaPagina(pagina),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
