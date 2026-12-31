import type { Loja } from "./types";

/** Serviços que só esta loja tem, comparando com as outras. */
export function servicosExclusivos(lojas: Loja[], loja: Loja): string[] {
  const outros = new Set<string>();
  for (const o of lojas)
    if (o.id !== loja.id)
      for (const s of o.servicos) outros.add(s.toLowerCase());
  return loja.servicos.filter((s) => s.trim() && !outros.has(s.toLowerCase()));
}

export function listar(a: string[]): string {
  return a.length < 2
    ? a.join("")
    : `${a.slice(0, -1).join(", ")} e ${a[a.length - 1]}`;
}

/** Qual loja começa aberta na página: a primeira que está funcionando, na ordem cadastrada. */
export function lojaInicial<T extends { aberto: boolean }>(
  estados: T[],
): number {
  return estados.findIndex((e) => e.aberto);
}
