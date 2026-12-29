/** Dias à frente relidos uma vez por dia, para contas criadas há muito tempo. */
export const DIAS_FUTUROS = 360;

const somar = (data: string, dias: number) =>
  new Date(Date.parse(data + "T12:00:00Z") + dias * 86400000)
    .toISOString()
    .slice(0, 10);

/**
 * Há importação concluída para todos os vencimentos de `de` a `ate`?
 * O cursor só chega a um dia depois de a rotina daquele dia ter lido os três
 * dias anteriores e os próximos DIAS_FUTUROS.
 */
export function lancamentosCobertos(
  de: string,
  ate: string,
  cursor: string | null,
  concluidos: { de: string; ate: string }[],
) {
  const dia = cursor?.slice(0, 10);
  const faixas = [
    ...concluidos,
    ...(dia ? [{ de: somar(dia, -3), ate: somar(dia, DIAS_FUTUROS) }] : []),
  ].sort((a, b) => a.de.localeCompare(b.de));
  let falta = de;
  for (const f of faixas)
    if (f.de <= falta && f.ate >= falta) falta = somar(f.ate, 1);
  return falta > ate;
}
