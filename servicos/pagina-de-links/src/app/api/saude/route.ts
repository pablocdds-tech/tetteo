import { carregarConfiguracao } from "@/services/configuracao";

export const dynamic = "force-dynamic";

/** Verificação de saúde para o Dokploy: responde 200 quando o servidor consegue montar o site. */
export async function GET() {
  try {
    await carregarConfiguracao();
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
