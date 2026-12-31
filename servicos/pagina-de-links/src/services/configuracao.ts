import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { ConfiguracaoDoSite } from "@/domain/types";

/**
 * De onde vem o conteúdo do site. Hoje: um arquivo JSON (SITE_CONFIG ou o de
 * demonstração). Amanhã: o Tetteo, por empresa, marca e unidade. Quem consome
 * só conhece esta função.
 */
export async function carregarConfiguracao(): Promise<ConfiguracaoDoSite> {
  const arquivo = process.env.SITE_CONFIG
    ? path.resolve(/* turbopackIgnore: true */ process.env.SITE_CONFIG)
    : path.join(process.cwd(), "src/config/site.demo.json");
  const cfg = JSON.parse(
    await fs.readFile(arquivo, "utf8"),
  ) as ConfiguracaoDoSite;
  if (!cfg.marca?.nome || !Array.isArray(cfg.lojas))
    throw new Error(`Configuração inválida em ${arquivo}`);
  return cfg;
}
