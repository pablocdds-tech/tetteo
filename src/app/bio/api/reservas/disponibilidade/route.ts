import { paginaNoAr } from "@/modules/links/services/publico";
import { horariosLivres } from "@/modules/links/services/reservas";
import { passouDoLimite, responder } from "../../../entrada";

/** GET /api/reservas/disponibilidade — os horários de um dia. */
export async function GET(request: Request) {
  if (passouDoLimite("medir", request.headers))
    return responder(429, { horarios: [] });
  const q = new URL(request.url).searchParams;
  const pagina = await paginaNoAr();
  const horarios =
    pagina &&
    (await horariosLivres(pagina, {
      lojaId: q.get("loja") ?? "",
      data: q.get("data") ?? "",
      pessoas: Number(q.get("pessoas")),
      ambiente: q.get("ambiente") || undefined,
    }));
  return responder(horarios ? 200 : 400, { horarios: horarios ?? [] });
}
