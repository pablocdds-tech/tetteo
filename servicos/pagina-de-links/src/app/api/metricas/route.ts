import { carregarConfiguracao } from "@/services/configuracao";
import { lerMetricas } from "@/services/metricas";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cfg = await carregarConfiguracao();
    return Response.json(
      { agora: new Date().toISOString(), lojas: await lerMetricas(cfg) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Falha na fonte: a página some com os indicadores, nunca mostra número velho.
    return Response.json({ erro: "indisponivel" }, { status: 503 });
  }
}
