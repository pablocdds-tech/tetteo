/**
 * AS DATAS DO ESTOQUE, NO RELÓGIO DA LOJA.
 *
 * O servidor roda em UTC e a loja está em Mossoró (UTC−3). Uma data
 * formatada sem dizer o fuso sai no relógio de quem formata: no servidor, a
 * contagem das 22:25 aparecia como 01:25 do dia seguinte; no navegador, como
 * 22:25 — a mesma contagem com duas horas, conforme a tela.
 *
 * Então toda data das telas de Estoque passa por aqui, com o fuso da unidade
 * (`services/fuso.ts`).
 *
 * UMA EXCEÇÃO QUE PARECE DETALHE E NÃO É: a data SEM HORA. O formulário da
 * nota ("chegou em") e o da saída antiga ("quando") pedem só o dia, e o
 * sistema o guarda como meia-noite. Converter essa meia-noite para o fuso da
 * loja a empurraria para as 21h da VÉSPERA — a nota de 5 de janeiro
 * apareceria como "04/01". Para essas, vale o dia como foi gravado, e a hora
 * não é mostrada: ninguém a informou.
 */

/** Meia-noite exata em UTC: o sinal de que só o DIA foi informado. */
export function ehDataSemHora(data: Date) {
  return (
    data.getUTCHours() === 0 &&
    data.getUTCMinutes() === 0 &&
    data.getUTCSeconds() === 0 &&
    data.getUTCMilliseconds() === 0
  );
}

export type FormatadorDaLoja = {
  /** "05/01" */
  dia: (data: Date) => string;
  /** "05/01/2027" */
  diaComAno: (data: Date) => string;
  /** "05/01 22:25" — ou só "05/01" quando a hora nunca foi informada. */
  diaEHora: (data: Date) => string;
  /** "05/01/2027 22:25" — ou só "05/01/2027", pelo mesmo motivo. */
  diaComAnoEHora: (data: Date) => string;
};

/** O fuso usado quando a tela não informa o da unidade. */
export const FUSO_PADRAO = "America/Fortaleza";

const formatadores = new Map<string, FormatadorDaLoja>();

export function formatadorDaLoja(fuso: string): FormatadorDaLoja {
  const pronto = formatadores.get(fuso);
  if (pronto) return pronto;

  const fazer = (
    timeZone: string,
    opcoes: Intl.DateTimeFormatOptions,
  ): Intl.DateTimeFormat =>
    new Intl.DateTimeFormat("pt-BR", { timeZone, ...opcoes });

  const curto = { day: "2-digit", month: "2-digit" } as const;
  const comAno = { ...curto, year: "numeric" } as const;
  const comHora = { ...curto, hour: "2-digit", minute: "2-digit" } as const;

  const naLoja = {
    dia: fazer(fuso, curto),
    diaComAno: fazer(fuso, comAno),
    diaEHora: fazer(fuso, comHora),
    diaComAnoEHora: fazer(fuso, {
      ...comAno,
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
  const comoGravado = {
    dia: fazer("UTC", curto),
    diaComAno: fazer("UTC", comAno),
  };

  // O Intl separa dia e hora com vírgula ("05/01, 22:25"); a tela não.
  const semVirgula = (texto: string) => texto.replace(", ", " ");

  const formatador: FormatadorDaLoja = {
    dia: (data) =>
      (ehDataSemHora(data) ? comoGravado.dia : naLoja.dia).format(data),
    diaComAno: (data) =>
      (ehDataSemHora(data) ? comoGravado.diaComAno : naLoja.diaComAno).format(
        data,
      ),
    diaEHora: (data) =>
      ehDataSemHora(data)
        ? comoGravado.dia.format(data)
        : semVirgula(naLoja.diaEHora.format(data)),
    diaComAnoEHora: (data) =>
      ehDataSemHora(data)
        ? comoGravado.diaComAno.format(data)
        : semVirgula(naLoja.diaComAnoEHora.format(data)),
  };
  formatadores.set(fuso, formatador);
  return formatador;
}
