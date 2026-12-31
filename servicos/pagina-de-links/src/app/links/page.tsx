import { PaginaDeLinks } from "@/components/PaginaDeLinks";
import { carregarConfiguracao } from "@/services/configuracao";
import { lerMetricas } from "@/services/metricas";

export const dynamic = "force-dynamic";

export default async function Links({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cfg = await carregarConfiguracao();
  const p = await searchParams;
  // Relógio de teste: só vale quando o servidor foi iniciado com RELOGIO_DE_TESTE=1.
  const pedido =
    typeof p.agora === "string" && process.env.RELOGIO_DE_TESTE === "1"
      ? Date.parse(p.agora)
      : NaN;
  const agora = Number.isFinite(pedido) ? new Date(pedido) : new Date();
  const metricas = await lerMetricas(cfg).catch(() => ({}));
  return (
    <PaginaDeLinks
      cfg={cfg}
      agoraInicial={agora.toISOString()}
      metricasIniciais={metricas}
    />
  );
}
