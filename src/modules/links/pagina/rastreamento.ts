import type { NomeDoEvento } from "./origem";
import type { Rastreamento } from "./types";

/** O código vira parte de um endereço e de um script: só entra no formato exato. */
const FORMATO = {
  pixel: /^\d{10,20}$/,
  ga4: /^G-[A-Z0-9]{6,14}$/,
  gtm: /^GTM-[A-Z0-9]{5,12}$/,
};
export function errosDoRastreamento(r: Rastreamento = {}): string[] {
  const e: string[] = [];
  if (r.pixel && !FORMATO.pixel.test(r.pixel))
    e.push("Pixel do Facebook: cole só o número, como 123456789012345.");
  if (r.ga4 && !FORMATO.ga4.test(r.ga4))
    e.push("Google Analytics: o código começa com G-, como G-ABC123DEF4.");
  if (r.gtm && !FORMATO.gtm.test(r.gtm))
    e.push("Tag Manager: o código começa com GTM-, como GTM-ABC1234.");
  return e;
}
/** Nulo quando não há conta ligada: aí nem a pergunta aparece. */
export function rastreamentoValido(r?: Rastreamento): Rastreamento | null {
  const v: Rastreamento = {};
  for (const k of ["pixel", "ga4", "gtm"] as const)
    if (r?.[k] && FORMATO[k].test(r[k])) v[k] = r[k];
  return Object.keys(v).length ? v : null;
}

/** "Facebook", "Google" ou os dois: é o que a pergunta ao cliente cita. */
export const quemMede = (r: Rastreamento) =>
  [r.pixel && "Facebook", (r.ga4 || r.gtm) && "Google"]
    .filter(Boolean)
    .join(" e ");

/**
 * O que cada toque vira lá fora. "Pedir" não usa o evento de compra nem o de
 * início de compra: o cardápio já pode mandar os dele, e somaria em dobro.
 */
export const EVENTO_EXTERNO: Partial<
  Record<NomeDoEvento, { pixel: string; proprio?: true; google: string }>
> = {
  order_click: { pixel: "TocouEmPedir", proprio: true, google: "pedir" },
  highlight_click: { pixel: "ViewContent", google: "ver_destaque" },
  whatsapp_click: { pixel: "Contact", google: "whatsapp" },
  maps_click: { pixel: "FindLocation", google: "mapa" },
  link_click: { pixel: "TocouEmBotao", proprio: true, google: "botao" },
};
