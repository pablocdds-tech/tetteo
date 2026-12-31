import "server-only";
import type { MetricasDaLoja } from "@/domain/metricas";
import type { ConfiguracaoDoSite } from "@/domain/types";
import { metricasMedidas } from "./pedidos";

/**
 * Fonte dos indicadores. Cada fonte devolve um mapa chave-da-loja → métricas.
 *   nenhuma       nada é exibido
 *   demonstracao  valores do arquivo, rotulados "Demonstração" na tela
 *   previsao      previsão configurada pelo dono, rotulada "Previsão da casa"
 *   cardapioweb   medido nos pedidos reais do Cardápio Web (src/services/pedidos.ts)
 */
export async function lerMetricas(
  cfg: ConfiguracaoDoSite,
): Promise<Record<string, MetricasDaLoja>> {
  const { fonte, valores } = cfg.metricas;
  if (fonte === "cardapioweb") return metricasMedidas(cfg);
  if (fonte === "nenhuma" || !valores) return {};
  const out: Record<string, MetricasDaLoja> = {};
  for (const [chave, v] of Object.entries(valores)) {
    // O rótulo segue sempre a fonte declarada: um arquivo não consegue chamar previsão de "ao vivo".
    // A única exceção é a comparação visual local com a referência (COMPARACAO_VISUAL=1).
    const livre: Partial<MetricasDaLoja> =
      process.env.COMPARACAO_VISUAL === "1" ? (v as MetricasDaLoja) : {};
    out[chave] = {
      mostrar: true,
      janela: livre.janela ?? "hora",
      ...v,
      natureza: livre.natureza ?? fonte,
      atualizadoEm: new Date().toISOString(),
    };
  }
  return out;
}
