/**
 * HORÁRIOS DA LOJA NO FORMATO DO PADRÃO.
 *
 * O Tetteo guarda "abre 18:00, fecha 02:00" por dia, no fuso da unidade. O
 * padrão quer horas em UTC (`HH:MM:SSZ`) por dia da semana. Uma loja de São
 * Paulo que abre segunda às 18h e fecha às 2h atende, em UTC, de segunda 21:00
 * a terça 05:00 — o período é cortado à meia-noite UTC para não haver dúvida
 * sobre em que dia ele termina.
 */

const DIAS = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
] as const;
export type DiaOd = (typeof DIAS)[number];
export type HorasOd = {
  dayOfWeek: DiaOd[];
  timePeriods: { startTime: string; endTime: string };
};

const DIA = 1440;
const SEMANA = 7 * DIA;
const minutos = (hora: string) =>
  Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
const formatar = (minuto: number) =>
  `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}:00Z`;

/** Quantos minutos o relógio do fuso está à frente do UTC (São Paulo: -180). */
export function deslocamentoMinutos(fuso: string, agora: Date) {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: fuso,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(agora);
  const n = (tipo: string) =>
    Number(partes.find((p) => p.type === tipo)?.value ?? 0);
  const local = Date.UTC(
    n("year"),
    n("month") - 1,
    n("day"),
    n("hour"),
    n("minute"),
    n("second"),
  );
  return Math.round((local - Math.floor(agora.getTime() / 1000) * 1000) / 6e4);
}

/**
 * Sete dias (domingo = 0) no fuso da loja viram os períodos da semana em UTC.
 * `fecha` menor ou igual a `abre` quer dizer que a loja fecha no dia seguinte.
 */
export function semanaEmUtc(
  horarios: { aberto: boolean; abre: string; fecha: string }[],
  fuso: string,
  agora: Date,
): HorasOd[] {
  const deslocamento = deslocamentoMinutos(fuso, agora);
  const aberta = new Uint8Array(SEMANA);
  horarios.slice(0, 7).forEach((dia, indice) => {
    if (!dia.aberto) return;
    const abre = minutos(dia.abre);
    const fecha = minutos(dia.fecha);
    const duracao = fecha > abre ? fecha - abre : fecha + DIA - abre;
    const inicio = indice * DIA + abre - deslocamento;
    for (let m = 0; m < duracao; m++)
      aberta[(((inicio + m) % SEMANA) + SEMANA) % SEMANA] = 1;
  });
  const grupos = new Map<string, HorasOd>();
  for (let dia = 0; dia < 7; dia++) {
    let inicio = -1;
    for (let m = 0; m <= DIA; m++) {
      const ligado = m < DIA && aberta[dia * DIA + m] === 1;
      if (ligado && inicio < 0) inicio = m;
      if (!ligado && inicio >= 0) {
        const periodo = {
          startTime: formatar(inicio),
          // O dia termina em 23:59:59; "24:00" não existe no formato.
          endTime: m === DIA ? "23:59:59Z" : formatar(m),
        };
        const chave = `${periodo.startTime}-${periodo.endTime}`;
        const grupo = grupos.get(chave);
        if (grupo) grupo.dayOfWeek.push(DIAS[dia]);
        else
          grupos.set(chave, { dayOfWeek: [DIAS[dia]], timePeriods: periodo });
        inicio = -1;
      }
    }
  }
  return [...grupos.values()];
}
