import fs from "node:fs";
import type { Page } from "@playwright/test";

export const BASE = "http://localhost:3101";
export const DEMO = "http://localhost:3102";
/** Fortaleza é UTC-3 o ano todo. 29/12/2026 é uma terça comum; 31/12 está nos dias fechados do fixture. */
export const HORA = {
  antes: "2026-12-29T15:00:00-03:00",
  soDelivery: "2026-12-29T16:50:00-03:00",
  aberto: "2026-12-29T20:00:00-03:00",
  madrugada: "2026-12-30T00:30:00-03:00",
  fechou: "2026-12-30T01:30:00-03:00",
  diaFechado: "2026-12-31T12:00:00-03:00",
};

/** Abre a página com o relógio do navegador e o do servidor no mesmo instante. */
export async function abrir(page: Page, iso: string, extra = "", base = BASE) {
  await page.clock.install({ time: new Date(iso) });
  await page.goto(
    `${base}/links?o=site&agora=${encodeURIComponent(iso)}${extra}`,
  );
  await page.locator(".lojas").waitFor();
  await page.clock.runFor(100);
}

export const loja = (page: Page, nome: string) =>
  page.locator(".loja", {
    has: page.locator(".nome b", { hasText: new RegExp(`^${nome}$`) }),
  });

export function lerRegistros(
  colecao: "sugestoes" | "eventos",
  porta = 3101,
): Record<string, unknown>[] {
  const f = `tests/.saida/dados-${porta}/${colecao}.jsonl`;
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}
