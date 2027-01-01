/**
 * O CALENDÁRIO DA OPERAÇÃO.
 *
 * O dia de uma pizzaria não acaba à meia-noite. A pizza que sai às 0h30 de
 * segunda é venda de DOMINGO — foi feita pelo turno de domingo, com a massa
 * de domingo, e entra no fechamento de domingo. Cortar o dia no relógio
 * partiria um turno em dois e mandaria a madrugada inteira para a semana
 * errada.
 *
 * Então existem três decisões, e as três são de quem manda na loja:
 *
 *   FUSO             onde a loja está. Mossoró é America/Fortaleza, e o
 *                    servidor roda em UTC: sem o fuso, "segunda" começaria às
 *                    21h de domingo.
 *   HORA DE CORTE    quando o dia vira. Antes dela, ainda é ontem.
 *   PRIMEIRO DIA     em que dia a semana começa.
 *
 * Funções puras: quem chama passa o instante. É o que permite testar "a venda
 * das 3h59 de segunda" sem esperar até segunda.
 */

export type Calendario = {
  /** Nome IANA: "America/Fortaleza". */
  fuso: string;
  /** "04:00". */
  horaDeCorte: string;
  /** 0 = domingo … 6 = sábado. */
  diaInicialDaSemana: number;
};

export const CALENDARIO_PADRAO: Calendario = {
  fuso: "America/Fortaleza",
  horaDeCorte: "04:00",
  diaInicialDaSemana: 1,
};

export type Periodo = {
  tipo: "SEMANA" | "MES" | "ANO" | "PERSONALIZADO";
  /** O primeiro e o último DIA DE OPERAÇÃO, "AAAA-MM-DD". Os dois inclusos. */
  primeiroDia: string;
  ultimoDia: string;
  /** Os limites em instantes: de `inicio` (incluso) a `fim` (excluso). */
  inicio: Date;
  fim: Date;
  rotulo: string;
};

const MS_DIA = 86_400_000;

function minutosDoCorte(horaDeCorte: string) {
  const partes = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(horaDeCorte);
  if (!partes) return 4 * 60;
  return Number(partes[1]) * 60 + Number(partes[2]);
}

const formatadores = new Map<string, Intl.DateTimeFormat>();

/** O relógio de parede da loja num instante. */
function partesNoFuso(instante: Date, fuso: string) {
  let formatador = formatadores.get(fuso);
  if (!formatador) {
    formatador = new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatadores.set(fuso, formatador);
  }
  const partes: Record<string, number> = {};
  for (const p of formatador.formatToParts(instante)) {
    if (p.type !== "literal") partes[p.type] = Number(p.value);
  }
  return partes as {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  };
}

/**
 * O instante em que o relógio de parede da loja marca aquela data e hora.
 *
 * Não existe conta direta para isso — o desvio do fuso depende do próprio
 * instante (horário de verão). Chuta-se em UTC, mede-se o erro e corrige-se;
 * duas voltas bastam para qualquer fuso.
 */
function instanteNoFuso(
  ano: number,
  mes: number,
  dia: number,
  minutos: number,
  fuso: string,
) {
  const alvo = Date.UTC(ano, mes - 1, dia, 0, minutos);
  let instante = alvo;
  for (let volta = 0; volta < 2; volta++) {
    const p = partesNoFuso(new Date(instante), fuso);
    const visto = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    instante += alvo - visto;
  }
  return new Date(instante);
}

function lerDia(dia: string) {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!partes) throw new Error(`Dia inválido: "${dia}". Use AAAA-MM-DD.`);
  return {
    ano: Number(partes[1]),
    mes: Number(partes[2]),
    dia: Number(partes[3]),
  };
}

function escreverDia(utc: number) {
  return new Date(utc).toISOString().slice(0, 10);
}

/** Soma dias a um "AAAA-MM-DD", sem passar por fuso nenhum. */
export function somarDias(dia: string, quantos: number) {
  const { ano, mes, dia: d } = lerDia(dia);
  return escreverDia(Date.UTC(ano, mes - 1, d) + quantos * MS_DIA);
}

/** Quantos dias de `de` até `ate`, os dois inclusos. */
export function diasEntre(de: string, ate: string) {
  const a = lerDia(de);
  const b = lerDia(ate);
  return (
    Math.round(
      (Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) /
        MS_DIA,
    ) + 1
  );
}

/** 0 = domingo … 6 = sábado. */
function diaDaSemana(dia: string) {
  const { ano, mes, dia: d } = lerDia(dia);
  return new Date(Date.UTC(ano, mes - 1, d)).getUTCDay();
}

/**
 * A que dia de operação um instante pertence.
 *
 * Antes da hora de corte, ainda é o dia anterior. É esta função que decide
 * que a venda das 0h30 de segunda é de domingo.
 */
export function diaDeOperacao(instante: Date, calendario: Calendario) {
  const p = partesNoFuso(instante, calendario.fuso);
  const hoje = Date.UTC(p.year, p.month - 1, p.day);
  const minutos = p.hour * 60 + p.minute;
  return escreverDia(
    minutos < minutosDoCorte(calendario.horaDeCorte) ? hoje - MS_DIA : hoje,
  );
}

/** O instante em que um dia de operação começa. */
export function inicioDoDia(dia: string, calendario: Calendario) {
  const { ano, mes, dia: d } = lerDia(dia);
  return instanteNoFuso(
    ano,
    mes,
    d,
    minutosDoCorte(calendario.horaDeCorte),
    calendario.fuso,
  );
}

const diaEMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** Um período entre dois dias de operação, os dois inclusos. */
export function periodoEntre(
  primeiroDia: string,
  ultimoDia: string,
  calendario: Calendario,
  tipo: Periodo["tipo"] = "PERSONALIZADO",
  rotulo?: string,
): Periodo {
  if (ultimoDia < primeiroDia) {
    throw new Error("O fim do período é anterior ao começo.");
  }
  return {
    tipo,
    primeiroDia,
    ultimoDia,
    inicio: inicioDoDia(primeiroDia, calendario),
    fim: inicioDoDia(somarDias(ultimoDia, 1), calendario),
    rotulo: rotulo ?? `${diaEMes(primeiroDia)} a ${diaEMes(ultimoDia)}`,
  };
}

/** A semana de operação que contém aquele dia. */
export function semanaDoDia(dia: string, calendario: Calendario): Periodo {
  const recuo = (diaDaSemana(dia) - calendario.diaInicialDaSemana + 7) % 7;
  const primeiro = somarDias(dia, -recuo);
  const ultimo = somarDias(primeiro, 6);
  return periodoEntre(
    primeiro,
    ultimo,
    calendario,
    "SEMANA",
    `${diaEMes(primeiro)} a ${diaEMes(ultimo)}`,
  );
}

/** A semana de operação em que um instante cai. */
export function semanaDe(instante: Date, calendario: Calendario) {
  return semanaDoDia(diaDeOperacao(instante, calendario), calendario);
}

/** A semana `quantas` semanas antes (positivo) ou depois (negativo). */
export function semanaAnterior(
  semana: Periodo,
  calendario: Calendario,
  quantas = 1,
) {
  return semanaDoDia(somarDias(semana.primeiroDia, -7 * quantas), calendario);
}

/** As últimas `quantas` semanas, da mais antiga para a mais nova. */
export function ultimasSemanas(
  instante: Date,
  calendario: Calendario,
  quantas: number,
) {
  const atual = semanaDe(instante, calendario);
  return Array.from({ length: quantas }, (_, i) =>
    semanaAnterior(atual, calendario, quantas - 1 - i),
  );
}

/** O mês de operação que contém aquele dia. */
export function mesDoDia(dia: string, calendario: Calendario): Periodo {
  const { ano, mes } = lerDia(dia);
  const primeiro = escreverDia(Date.UTC(ano, mes - 1, 1));
  const ultimo = escreverDia(Date.UTC(ano, mes, 0));
  return periodoEntre(
    primeiro,
    ultimo,
    calendario,
    "MES",
    `${MESES[mes - 1]} de ${ano}`,
  );
}

export function mesDe(instante: Date, calendario: Calendario) {
  return mesDoDia(diaDeOperacao(instante, calendario), calendario);
}

export function mesAnterior(mes: Periodo, calendario: Calendario) {
  return mesDoDia(somarDias(mes.primeiroDia, -1), calendario);
}

/** Do primeiro dia do ano até o dia de operação daquele instante. */
export function anoAte(instante: Date, calendario: Calendario): Periodo {
  const hoje = diaDeOperacao(instante, calendario);
  const { ano } = lerDia(hoje);
  return periodoEntre(
    `${ano}-01-01`,
    hoje,
    calendario,
    "ANO",
    `${ano}, até ${diaEMes(hoje)}`,
  );
}

/**
 * Onde um período está em relação a agora.
 *
 * Um período em andamento não tem CMV fechado — tem, no máximo, uma prévia.
 * A tela precisa saber a diferença para não comparar três dias com uma
 * semana inteira.
 */
export function andamentoDoPeriodo(
  periodo: Periodo,
  agora: Date,
): "FUTURO" | "EM_ANDAMENTO" | "ENCERRADO" {
  if (agora < periodo.inicio) return "FUTURO";
  if (agora < periodo.fim) return "EM_ANDAMENTO";
  return "ENCERRADO";
}
