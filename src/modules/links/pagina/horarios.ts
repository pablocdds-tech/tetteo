/**
 * Motor de funcionamento das lojas.
 *
 * Reproduz os textos e os limites observados na referência ("Aberto agora",
 * "Só delivery agora", "Delivery abre às 16h45", "Fechado hoje"...) e acrescenta
 * regras próprias, marcadas como PROPOSTA em docs/business-rules.
 *
 * Ordem de prioridade (da mais forte para a mais fraca):
 *   1. Pausa manual da loja
 *   2. Data especial da loja (fechado ou horário diferente)
 *   3. Dia fechado para todas as lojas
 *   4. Horário semanal
 */
import type {
  DataEspecial,
  HorarioDia,
  Intervalo,
  Loja,
  Servico,
} from "./types";

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SERVICOS: Servico[] = ["salao", "delivery", "retirada"];
const DIA_MS = 86_400_000;

export type EstadoDaLoja = {
  aberto: boolean;
  /** Serviços funcionando agora. */
  servicosAbertos: Servico[];
  texto: string;
  /** Texto longo demais para uma linha no celular: quebra depois de "Delivery abre". */
  duasLinhas: boolean;
  /** Linha de horários do cartão aberto. */
  horasHoje: string;
  /** Aviso de fechamentos nos próximos 15 dias, ou "". */
  avisoFechados: string;
  mensagem?: string;
  motivo: "pausa" | "data_especial" | "dia_fechado" | "horario";
};

export function minutos(h: string | undefined): number | null {
  const m = /^((?:[01]?\d|2[0-3])):([0-5]\d)$/.exec(h ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function formatarHora(h: string): string {
  return h.replace(":", "h");
}

/** Data, dia da semana e minutos do dia no fuso da loja. */
export function relogioLocal(agora: Date, fuso: string) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora);
  const v: Record<string, string> = {};
  for (const p of partes) v[p.type] = p.value;
  return {
    data: `${v.year}-${v.month}-${v.day}`,
    dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(v.weekday),
    minuto: Number(v.hour) * 60 + Number(v.minute),
  };
}

function somarDias(data: string, n: number): string {
  return new Date(Date.parse(`${data}T12:00:00Z`) + n * DIA_MS)
    .toISOString()
    .slice(0, 10);
}

type Janela = { inicio: number; fim: number; intervalo: Intervalo };
type DiaEfetivo = {
  fechadoPorData: boolean;
  motivo: EstadoDaLoja["motivo"];
  mensagem?: string;
  janelas: Record<Servico, Janela[]>;
};

function janelas(lista: Intervalo[] | undefined): Janela[] {
  const out: Janela[] = [];
  for (const i of lista ?? []) {
    const a = minutos(i.abre);
    const b = minutos(i.fecha);
    if (a == null || b == null) continue; // intervalo inválido é ignorado, nunca "aberto por engano"
    out.push({ inicio: a, fim: b <= a ? b + 1440 : b, intervalo: i });
  }
  return out.sort((x, y) => x.inicio - y.inicio);
}

function vazio(): Record<Servico, Janela[]> {
  return { salao: [], delivery: [], retirada: [] };
}

/** O horário que vale em uma data, já aplicadas as exceções. */
export function diaEfetivo(
  loja: Loja,
  data: string,
  dia: number,
  diasFechados: string[],
): DiaEfetivo {
  const especial: DataEspecial | undefined = (loja.datasEspeciais ?? []).find(
    (d) => d.data === data,
  );
  if (especial?.tipo === "fechado") {
    return {
      fechadoPorData: true,
      motivo: "data_especial",
      mensagem: especial.mensagem,
      janelas: vazio(),
    };
  }
  if (especial?.tipo === "horario") {
    return {
      fechadoPorData: false,
      motivo: "data_especial",
      mensagem: especial.mensagem,
      janelas: {
        salao: janelas(especial.salao),
        delivery: janelas(especial.delivery),
        retirada: janelas(especial.retirada),
      },
    };
  }
  if (diasFechados.includes(data)) {
    return { fechadoPorData: true, motivo: "dia_fechado", janelas: vazio() };
  }
  const h: HorarioDia | undefined = loja.horarios.find(
    (x) => Number(x.dia) === dia,
  );
  return {
    fechadoPorData: false,
    motivo: "horario",
    janelas: {
      salao: janelas(h?.salao),
      delivery: janelas(h?.delivery),
      retirada: janelas(h?.retirada),
    },
  };
}

function primeiraAbertura(
  d: DiaEfetivo,
  depoisDe = -1,
): { servico: Servico; janela: Janela } | null {
  let melhor: { servico: Servico; janela: Janela } | null = null;
  for (const s of SERVICOS) {
    for (const j of d.janelas[s]) {
      if (j.inicio <= depoisDe) continue;
      // empate: o salão vem primeiro, e o texto fica "Abre às"
      if (!melhor || j.inicio < melhor.janela.inicio)
        melhor = { servico: s, janela: j };
    }
  }
  return melhor;
}

function textoAbre(
  p: { servico: Servico; janela: Janela },
  quando: string,
): string {
  const hora = formatarHora(p.janela.intervalo.abre);
  if (p.servico === "delivery") return `Delivery abre ${quando}${hora}`;
  if (p.servico === "retirada") return `Retirada abre ${quando}${hora}`;
  return `Abre ${quando}${hora}`;
}

function faixa(js: Janela[]): string {
  return js
    .map(
      (j) =>
        `das ${formatarHora(j.intervalo.abre)} às ${formatarHora(j.intervalo.fecha)}`,
    )
    .join(" e ");
}

function horasDoDia(d: DiaEfetivo): string {
  const { salao, delivery, retirada } = d.janelas;
  if (!salao.length && !delivery.length && !retirada.length)
    return "Fechado hoje";
  const partes: string[] = [];
  const mesmoQueSalao =
    delivery.length === salao.length &&
    delivery.every(
      (j, i) => j.inicio === salao[i].inicio && j.fim === salao[i].fim,
    );
  if (salao.length && (!delivery.length || mesmoQueSalao) && !retirada.length)
    return `Hoje ${faixa(salao)}`;
  if (salao.length) partes.push(`salão ${faixa(salao)}`);
  if (delivery.length) {
    // delivery que só fecha mais tarde que o salão: "delivery até 01h00"
    const soEstende =
      salao.length === 1 &&
      delivery.length === 1 &&
      delivery[0].inicio === salao[0].inicio &&
      delivery[0].fim > salao[0].fim;
    partes.push(
      soEstende
        ? `delivery até ${formatarHora(delivery[0].intervalo.fecha)}`
        : `delivery ${faixa(delivery)}`,
    );
  }
  if (retirada.length) partes.push(`retirada ${faixa(retirada)}`);
  return `Hoje: ${partes.join(" · ")}`;
}

/** "Fechamos em 24/12, 31/12 e 01/01": só os próximos 15 dias, sem contar hoje. */
export function avisoDeFechamentos(
  loja: Loja,
  hoje: string,
  diasFechados: string[],
): string {
  const datas = new Set<string>();
  for (let i = 1; i <= 15; i++) {
    const d = somarDias(hoje, i);
    const especial = (loja.datasEspeciais ?? []).find((x) => x.data === d);
    if (especial ? especial.tipo === "fechado" : diasFechados.includes(d))
      datas.add(d);
  }
  const l = [...datas].sort().map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`);
  if (!l.length) return "";
  return `Fechamos em ${l.length > 1 ? `${l.slice(0, -1).join(", ")} e ` : ""}${l[l.length - 1]}`;
}

export function estadoDaLoja(
  loja: Loja,
  agora: Date,
  diasFechados: string[] = [],
): EstadoDaLoja {
  const { data, dia, minuto } = relogioLocal(agora, loja.fusoHorario);
  const hoje = diaEfetivo(loja, data, dia, diasFechados);
  const ontem = diaEfetivo(
    loja,
    somarDias(data, -1),
    (dia + 6) % 7,
    diasFechados,
  );
  const avisoFechados = avisoDeFechamentos(loja, data, diasFechados);
  const base = {
    duasLinhas: false,
    avisoFechados,
    mensagem: hoje.mensagem,
    motivo: hoje.motivo,
  };

  // 1. Pausa manual
  const pausa = loja.pausa;
  if (pausa?.ativa && (!pausa.ate || Date.parse(pausa.ate) > agora.getTime())) {
    return {
      ...base,
      aberto: false,
      servicosAbertos: [],
      texto: "Fechado agora",
      horasHoje: pausa.mensagem || "Voltamos em breve",
      mensagem: pausa.mensagem,
      motivo: "pausa",
    };
  }

  // 2 a 4. Quem está aberto agora: janelas de hoje e as de ontem que passam da meia-noite
  const abertos = SERVICOS.filter(
    (s) =>
      hoje.janelas[s].some((j) => minuto >= j.inicio && minuto < j.fim) ||
      ontem.janelas[s].some((j) => j.fim > 1440 && minuto < j.fim - 1440),
  );
  let horasHoje = horasDoDia(hoje);
  if (abertos.length) {
    const texto = abertos.includes("salao")
      ? "Aberto agora"
      : abertos.includes("delivery")
        ? "Só delivery agora"
        : "Só retirada agora";
    return {
      ...base,
      aberto: true,
      servicosAbertos: abertos,
      texto,
      horasHoje,
    };
  }

  // Fechado: quando volta?
  const maisTarde = primeiraAbertura(hoje, minuto);
  if (maisTarde) {
    const texto = textoAbre(maisTarde, "às ");
    return {
      ...base,
      aberto: false,
      servicosAbertos: [],
      texto,
      duasLinhas: /^Delivery abre /.test(texto),
      horasHoje,
    };
  }
  for (let i = 1; i <= 7; i++) {
    const d = diaEfetivo(loja, somarDias(data, i), (dia + i) % 7, diasFechados);
    const p = primeiraAbertura(d);
    if (!p) continue;
    const quando = `${i === 1 ? "amanhã" : DIAS[(dia + i) % 7]} às `;
    if (hoje.fechadoPorData) {
      const volta = `Voltamos ${quando}${formatarHora(p.janela.intervalo.abre)}`;
      horasHoje = `Fechado hoje · ${volta}`;
      return {
        ...base,
        aberto: false,
        servicosAbertos: [],
        texto: "Fechado hoje",
        horasHoje,
      };
    }
    const texto = textoAbre(p, quando);
    return {
      ...base,
      aberto: false,
      servicosAbertos: [],
      texto,
      duasLinhas: /^Delivery abre /.test(texto),
      horasHoje,
    };
  }
  return {
    ...base,
    aberto: false,
    servicosAbertos: [],
    texto: hoje.fechadoPorData ? "Fechado hoje" : "Fechado",
    horasHoje,
  };
}
