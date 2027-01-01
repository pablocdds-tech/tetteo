import { formatarMoeda } from "@/lib/numero";

/** Centavos inteiros → "R$ 1.234,56". */
export const moedaDeCentavos = (centavos: number) =>
  formatarMoeda(centavos / 100);

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "2027-01-05" → "05/01" (ou "05/01/2027", ou "ter 05/01"). Sem fuso. */
export function formatarDia(
  dia: string | null | undefined,
  formato: "curto" | "ano" | "semana" = "curto",
) {
  if (!dia) return "—";
  const [ano, mes, d] = dia.slice(0, 10).split("-");
  if (formato === "ano") return `${d}/${mes}/${ano}`;
  if (formato === "semana")
    return `${SEMANA[new Date(Date.UTC(+ano, +mes - 1, +d)).getUTCDay()]} ${d}/${mes}`;
  return `${d}/${mes}`;
}

/** Monta um endereço com filtros, deixando de fora os vazios. */
export function comFiltros(
  rota: string,
  filtros: Record<string, string | null | undefined>,
) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filtros)) if (v) qs.set(k, v);
  const texto = qs.toString();
  return texto ? `${rota}?${texto}` : rota;
}

export const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;
