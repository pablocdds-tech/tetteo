/** Horário de atendimento do cardápio online. Tudo em America/Sao_Paulo. */
export type DiaDeLoja = { aberto: boolean; abre: string; fecha: string };
export type HorariosDaLoja = {
  /** Sete posições; 0 é domingo. */
  horarios: DiaDeLoja[];
  /** Dias inteiros sem atendimento, em AAAA-MM-DD. */
  fechamentos: string[];
};
export type SituacaoLoja = {
  aberta: boolean;
  pausada: boolean;
  /** A loja não atende hoje por ser um dia fechado, e não por ser cedo. */
  fechadaHoje: boolean;
  fechaAs: string | null;
  proxima: { quando: string; hora: string } | null;
};

const FUSO = "America/Sao_Paulo";
const partes = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function local(instante: Date) {
  const p = Object.fromEntries(
    partes.formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return {
    dia: `${p.year}-${p.month}-${p.day}`,
    hora: `${p.hour}:${p.minute}`,
  };
}
const somarDias = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

function expediente(c: HorariosDaLoja, dia: string) {
  const d = c.horarios[diaDaSemana(dia)];
  if (!d?.aberto || c.fechamentos.includes(dia)) return null;
  return { ...d, viraODia: d.fecha <= d.abre };
}
function nomeDoDia(hoje: string, distancia: number) {
  if (distancia === 0) return "hoje";
  if (distancia === 1) return "amanhã";
  const dia = somarDias(hoje, distancia);
  const nome = SEMANA[diaDaSemana(dia)];
  return distancia < 7
    ? nome
    : `${nome}, ${dia.slice(8, 10)}/${dia.slice(5, 7)},`;
}
/** Primeira abertura depois de `ref`, que é agora ou o fim da pausa. */
function proximaAbertura(
  c: HorariosDaLoja,
  hoje: string,
  ref: { dia: string; hora: string },
) {
  const espera = Math.round(
    (Date.parse(`${ref.dia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) /
      86_400_000,
  );
  // Dois meses cobrem férias coletivas; além disso não há o que prometer.
  for (let n = 0; n <= 60; n++) {
    const e = expediente(c, somarDias(ref.dia, n));
    if (e && (n > 0 || ref.hora < e.abre))
      return { quando: nomeDoDia(hoje, espera + n), hora: e.abre };
  }
  return null;
}
/** Até quando o expediente em curso vai, ou nulo se a loja está fechada. */
function expedienteEmCurso(c: HorariosDaLoja, dia: string, hora: string) {
  const vespera = expediente(c, somarDias(dia, -1));
  if (vespera?.viraODia && hora < vespera.fecha) return vespera.fecha;
  const hoje = expediente(c, dia);
  if (hoje && hora >= hoje.abre && (hoje.viraODia || hora < hoje.fecha))
    return hoje.fecha;
  return null;
}

export function situacaoDaLoja(
  c: HorariosDaLoja,
  pausadaAte: Date | null,
  agora: Date,
): SituacaoLoja {
  const { dia, hora } = local(agora);
  const fechaAs = expedienteEmCurso(c, dia, hora);
  const base = {
    aberta: false,
    pausada: false,
    fechadaHoje: false,
    fechaAs: null,
  };
  const pausa = pausadaAte && pausadaAte > agora ? local(pausadaAte) : null;
  // A pausa só promete volta se ainda houver expediente quando ela acabar.
  const voltaDaPausa =
    pausa && expedienteEmCurso(c, pausa.dia, pausa.hora)
      ? { quando: nomeDoDia(dia, pausa.dia === dia ? 0 : 1), hora: pausa.hora }
      : null;
  if (fechaAs && !pausa)
    return { ...base, aberta: true, fechaAs, proxima: null };
  return {
    ...base,
    pausada: !!fechaAs && !!voltaDaPausa,
    fechadaHoje: c.fechamentos.includes(dia),
    proxima: voltaDaPausa ?? proximaAbertura(c, dia, pausa ?? { dia, hora }),
  };
}

export const horaCurta = (hora: string) => {
  const [h, m] = hora.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
};
export function textoDaSituacao(s: SituacaoLoja): string {
  if (s.aberta) return `Aberto até ${horaCurta(s.fechaAs!)}`;
  if (s.pausada)
    return `Pedidos pausados. Voltamos às ${horaCurta(s.proxima!.hora)}`;
  if (!s.proxima) return "Fechado";
  return `Fechado${s.fechadaHoje ? " hoje" : ""}. Abre ${s.proxima.quando} às ${horaCurta(s.proxima.hora)}`;
}
