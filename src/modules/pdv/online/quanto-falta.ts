/**
 * Quanto falta para a hora prevista, em horas e minutos cheios para cima.
 * Sem previsão, ou com ela vencida, devolve null: contagem negativa não existe.
 */
export function quantoFalta(
  previstoEm: string | null,
  agora: number,
): { horas: number; minutos: number } | null {
  if (!previstoEm) return null;
  const total = Math.ceil((Date.parse(previstoEm) - agora) / 60_000);
  return total > 0
    ? { horas: Math.floor(total / 60), minutos: total % 60 }
    : null;
}
