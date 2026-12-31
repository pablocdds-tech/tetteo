import type { NomeDoEvento } from "./origem";

export const ROTULO_ORIGEM: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  google: "Google",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  direto: "Direto, sem origem",
  outros: "Outros",
  "": "Antes de medir a origem",
};
const GRUPOS: [string, RegExp][] = [
  ["instagram", /^(ig|instagram)$|(^|\.)instagram\.com$/],
  ["facebook", /^(fb|facebook|meta)$|(^|\.)(facebook\.com|fb\.me)$/],
  ["whatsapp", /^(wa|zap|whatsapp)$|(^|\.)(whatsapp\.com|wa\.me)$/],
  ["tiktok", /^(tt|tiktok)$|(^|\.)tiktok\.com$/],
  ["google", /^google$|(^|\.)google\.[a-z.]+$/],
  ["direto", /^$|^direto$/],
];

/**
 * O navegador manda um texto qualquer; só um conjunto fechado é guardado. Sem
 * isso, qualquer pessoa encheria a tabela de origens inventadas.
 */
export function classificarOrigem(bruta: unknown, parceiros: string[]): string {
  const o = String(bruta ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 60);
  if (parceiros.includes(o)) return `p:${o}`;
  return GRUPOS.find(([, r]) => r.test(o))?.[0] ?? "outros";
}

export type Soma = {
  evento: string;
  origem: string;
  item: string;
  total: number;
};
const PEDIR: NomeDoEvento[] = ["order_click", "highlight_click"];

export function resumir(somas: Soma[]) {
  const contar = (l: Soma[], ...eventos: NomeDoEvento[]) =>
    l
      .filter((s) => (eventos as string[]).includes(s.evento))
      .reduce((n, s) => n + s.total, 0);
  const linha = (l: Soma[]) => {
    const visitas = contar(l, "page_view");
    const pedir = contar(l, ...PEDIR);
    return {
      visitas,
      pedir,
      whatsapp: contar(l, "whatsapp_click"),
      /** Toques para pedir a cada 100 visitas. Sem visita não há conta. */
      aCadaCem: visitas ? Math.round((pedir / visitas) * 100) : null,
    };
  };
  const origens = [...new Set(somas.map((s) => s.origem))]
    .map((origem) => ({
      origem,
      ...linha(somas.filter((s) => s.origem === origem)),
    }))
    .sort((a, b) => b.visitas - a.visitas || b.pedir - a.pedir);
  const itens = new Map<string, Soma>();
  for (const s of somas) {
    if (!s.item) continue;
    const k = `${s.evento} ${s.item}`;
    itens.set(k, { ...s, total: (itens.get(k)?.total ?? 0) + s.total });
  }
  return {
    ...linha(somas),
    mapa: contar(somas, "maps_click"),
    reservas: contar(somas, "reservation_complete"),
    origens,
    itens: [...itens.values()].sort((a, b) => b.total - a.total),
  };
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const mais = (data: string, n: number) =>
  new Date(Date.parse(data) + n * 86_400_000).toISOString().slice(0, 10);
const valido = (v: string | undefined): v is string =>
  !!v &&
  DIA.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;

/** O período da tela e o anterior, do mesmo tamanho. Pedido inválido vira 7 dias. */
export function lerPeriodo(
  q: { dias?: string; de?: string; ate?: string },
  hoje: string,
) {
  let de: string;
  let ate = hoje;
  let dias: string | null = null;
  if (valido(q.de) && valido(q.ate) && q.de <= q.ate) {
    ate = q.ate;
    de = q.de < mais(ate, -365) ? mais(ate, -365) : q.de;
  } else {
    dias = ["1", "7", "30", "90"].find((d) => d === q.dias) ?? "7";
    de = mais(hoje, 1 - Number(dias));
  }
  const tamanho = (Date.parse(ate) - Date.parse(de)) / 86_400_000 + 1;
  return {
    de,
    ate,
    dias,
    antes: { de: mais(de, -tamanho), ate: mais(de, -1) },
  };
}

export const codigoDoParceiro = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30);
/** Códigos que já têm outro sentido não podem virar parceiro. */
export const codigoReservado = (codigo: string) =>
  classificarOrigem(codigo, []) !== "outros" ||
  ["site", "outros"].includes(codigo);
