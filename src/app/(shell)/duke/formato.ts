/**
 * Como a tela do Duke escreve datas, números e durações.
 */

const FUSO = "America/Sao_Paulo";

const DIA_E_HORA = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: FUSO,
});
const SO_A_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeStyle: "short",
  timeZone: FUSO,
});

export const quando = (data: Date | string): string =>
  DIA_E_HORA.format(new Date(data));

export const hora = (data: Date | string): string =>
  SO_A_HORA.format(new Date(data));

export const inteiro = (valor: number): string => valor.toLocaleString("pt-BR");

export function duracao(ms: number | null): string | null {
  if (ms === null) return null;
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
}

/** "2 perguntas", "1 pergunta". */
export const plural = (n: number, um: string, varios: string): string =>
  `${inteiro(n)} ${n === 1 ? um : varios}`;
