import { avaliacoesDoGoogle } from "@/modules/links/services/conexoes";
import { paginaNoAr } from "@/modules/links/services/publico";
import { passouDoLimite } from "../../entrada";

/** GET /api/avaliacoes — busca no Google na hora. Nada é guardado, aqui nem no navegador. */
export async function GET(request: Request) {
  const semGuardar = { headers: { "Cache-Control": "no-store" } };
  // Cada consulta conta no limite do dia: só a própria página pode pedir.
  if (request.headers.get("sec-fetch-site") !== "same-origin")
    return new Response(null, { status: 403 });
  if (passouDoLimite("avaliacoes", request.headers))
    return new Response(null, { status: 429 });
  const pagina = await paginaNoAr();
  const lugar = pagina && (await avaliacoesDoGoogle(pagina));
  return lugar
    ? Response.json(lugar, semGuardar)
    : new Response(null, { status: 503, ...semGuardar });
}
