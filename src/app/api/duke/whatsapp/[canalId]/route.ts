import { receberDoWhatsapp } from "./receber";

export const runtime = "nodejs";

/**
 * POST /api/duke/whatsapp/<canal> — as mensagens que chegam no número do
 * Duke, entregues pelo Evolution.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`). A chamada é assinada
 * pelo Evolution com o segredo do canal. As travas moram em `receber.ts`.
 * Qualquer erro inesperado responde 503, para o Evolution tentar de novo.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ canalId: string }> },
) {
  try {
    return await receberDoWhatsapp(request, (await context.params).canalId);
  } catch {
    console.error("[duke] a entrada do WhatsApp falhou");
    return Response.json({ ok: false }, { status: 503 });
  }
}
