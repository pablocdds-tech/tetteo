import type { Avaliacao, Loja } from "./types";

/** Média das lojas pesada pela quantidade de avaliações de cada uma, e o total somado. */
export function notaGeral(
  lojas: Pick<Loja, "nota" | "avaliacoes">[],
): { media: number; total: number } | null {
  let soma = 0;
  let total = 0;
  for (const l of lojas) {
    const n = Number(l.nota);
    const q = Number(l.avaliacoes);
    if (n > 0 && q > 0) {
      soma += n * q;
      total += q;
    }
  }
  if (!total) return null;
  return { media: Math.round((soma / total) * 10) / 10, total };
}

export const notaBr = (n: number) => n.toFixed(1).replace(".", ",");
export const milharBr = (n: number) =>
  String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * Só comentários positivos (4 ou 5 estrelas, ou sem nota) e com texto; os mais
 * recentes primeiro; e um de cada loja logo no começo, na ordem das lojas.
 */
export function ordenarAvaliacoes(
  avs: Avaliacao[],
  lojas: Pick<Loja, "id">[],
): Avaliacao[] {
  const pos = avs.filter(
    (a) => (a.nota == null || Number(a.nota) >= 4) && a.texto.trim(),
  );
  pos.sort(
    (a, b) =>
      (b.atualizadoEm ?? "").localeCompare(a.atualizadoEm ?? "") ||
      (a.ordem ?? 0) - (b.ordem ?? 0),
  );
  const usados = new Set<string>();
  const frente: Avaliacao[] = [];
  for (const l of lojas) {
    const c = pos.find((a) => a.lojaId === l.id && !usados.has(a.id));
    if (c) {
      usados.add(c.id);
      frente.push(c);
    }
  }
  return frente.concat(pos.filter((a) => !usados.has(a.id)));
}

export function dataBr(iso: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}
