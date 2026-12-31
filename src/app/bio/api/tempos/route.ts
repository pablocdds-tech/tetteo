import { paginaNoAr, temposDaPagina } from "@/modules/links/services/publico";
import { passouDoLimite } from "../../entrada";

/** GET /api/tempos — só as médias. Falha apaga os números na tela, nunca os congela. */
export async function GET(request: Request) {
  if (passouDoLimite("medir", request.headers))
    return new Response(null, { status: 429 });
  const pagina = await paginaNoAr();
  return Response.json(
    { lojas: pagina ? await temposDaPagina(pagina, pagina.cfg) : {} },
    { headers: { "Cache-Control": "no-store" } },
  );
}
