/**
 * Origem do tráfego. O parâmetro próprio `o` vem antes de `utm_source`, porque
 * o Instagram acrescenta `utm_source=ig` sozinho no link da bio.
 */
export type Origem = {
  origem: string;
  midia?: string;
  campanha?: string;
  conteudo?: string;
  termo?: string;
  /** Só registra que o identificador existia; o valor não é guardado. */
  clique?: "fbclid" | "gclid";
};

const corte = (s: string | null) => (s ? s.slice(0, 40) : undefined);

export function origemDoTrafego(href: string, referrer = ""): Origem {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return { origem: "direto" };
  }
  const p = u.searchParams;
  let origem = corte(p.get("o")) || corte(p.get("utm_source"));
  if (!origem) {
    try {
      origem = referrer
        ? new URL(referrer).hostname.replace(/^www\./, "").slice(0, 40)
        : "direto";
    } catch {
      origem = "direto";
    }
  }
  return {
    origem: origem || "direto",
    midia: corte(p.get("utm_medium")),
    campanha: corte(p.get("utm_campaign")),
    conteudo: corte(p.get("utm_content")),
    termo: corte(p.get("utm_term")),
    clique: p.has("fbclid") ? "fbclid" : p.has("gclid") ? "gclid" : undefined,
  };
}

export const EVENTOS = [
  "page_view",
  "banner_click",
  "store_select",
  "order_click",
  "whatsapp_click",
  "maps_click",
  "highlight_click",
  "link_click",
  "instagram_click",
  "reservation_start",
  "reservation_complete",
  "job_application_start",
  "job_application_complete",
  "feedback_submit",
  "review_expand",
  "mascot_open",
  "mascot_click",
] as const;
export type NomeDoEvento = (typeof EVENTOS)[number];
