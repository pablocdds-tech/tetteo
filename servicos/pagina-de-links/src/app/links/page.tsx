import { PaginaDeLinks } from "@/components/PaginaDeLinks";
import { FaixaDePrevia } from "@/components/FaixaDePrevia";
import { configuracaoDaPagina } from "@/services/configuracao";
import { sessaoAtual } from "@/services/sessao";
import { lerMetricas } from "@/services/metricas";

export const dynamic = "force-dynamic";

export default async function Links({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = await searchParams;
  // Prévia do rascunho: só com sessão do painel. Para os demais, o parâmetro não muda o conteúdo.
  const { cfg, previa } = await configuracaoDaPagina(
    p.previa !== undefined,
    p.previa !== undefined ? await sessaoAtual() : null,
  );
  // Relógio de teste: só vale quando o servidor foi iniciado com RELOGIO_DE_TESTE=1.
  const pedido =
    typeof p.agora === "string" && process.env.RELOGIO_DE_TESTE === "1"
      ? Date.parse(p.agora)
      : NaN;
  const agora = Number.isFinite(pedido) ? new Date(pedido) : new Date();
  const metricas = await lerMetricas(cfg).catch(() => ({}));
  return (
    <>
      {previa && <FaixaDePrevia tema={cfg.tema} />}
      <PaginaDeLinks
        cfg={cfg}
        agoraInicial={agora.toISOString()}
        metricasIniciais={metricas}
      />
    </>
  );
}
