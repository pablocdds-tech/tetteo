/**
 * Reservas de mesa. Regras próprias (a referência cobra sinal por Pix e tem
 * etapas que não foram percorridas; ver docs/discovery/paginas.md).
 *
 * Tudo aqui é função pura: recebe as regras da loja e as reservas existentes
 * e devolve horários, mesas e validações. Quem grava é src/services.
 */
import { diaEfetivo, minutos, relogioLocal } from "./horarios";
import type { Loja, Mesa, RegrasDeReserva } from "./types";

export type StatusDaReserva =
  "solicitada" | "confirmada" | "cancelada" | "compareceu" | "nao_compareceu";

export type Reserva = {
  id: string;
  codigo: string;
  lojaId: string;
  data: string; // AAAA-MM-DD no fuso da loja
  hora: string; // HH:MM
  inicioMin: number;
  fimMin: number;
  pessoas: number;
  mesas: string[];
  ambiente?: string;
  nome: string;
  telefone: string; // só dígitos
  motivo?: string;
  observacoes?: string;
  status: StatusDaReserva;
  criadoEm: string;
  historico: { quando: string; evento: string }[];
};

/** Reservas que seguram mesa. Cancelada e não comparecimento liberam. */
const ATIVAS: StatusDaReserva[] = ["solicitada", "confirmada", "compareceu"];
export const seguraMesa = (r: Pick<Reserva, "status">) =>
  ATIVAS.includes(r.status);

export type Horario = {
  hora: string;
  inicioMin: number;
  disponivel: boolean;
  motivo?: "passou" | "antecedencia" | "bloqueado" | "lotado";
};

const hhmm = (m: number) =>
  `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const diaDaSemana = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay();
export const dataValida = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

/** Horários de chegada possíveis em uma data, sem olhar a ocupação. */
export function horariosDoDia(
  loja: Loja,
  regras: RegrasDeReserva,
  data: string,
  diasFechados: string[],
): number[] {
  if (!regras.ativa || !dataValida(data) || regras.passoMin <= 0) return [];
  const dia = diaDaSemana(data);
  const efetivo = diaEfetivo(loja, data, dia, diasFechados);
  if (efetivo.fechadoPorData) return [];
  let faixas: { inicio: number; fim: number }[];
  const proprias = (regras.janelas ?? []).filter((j) => Number(j.dia) === dia);
  if (regras.janelas?.length) {
    faixas = proprias.flatMap((j) => {
      const a = minutos(j.inicio);
      const b = minutos(j.fim);
      return a == null || b == null
        ? []
        : [{ inicio: a, fim: b < a ? b + 1440 : b }];
    });
  } else {
    // Sem janela própria: do abrir do salão até o último horário em que ainda cabe a ocupação inteira.
    faixas = efetivo.janelas.salao.map((j) => ({
      inicio: j.inicio,
      fim: j.fim - regras.duracaoMin,
    }));
  }
  const out = new Set<number>();
  for (const f of faixas)
    for (let m = f.inicio; m <= f.fim; m += regras.passoMin) out.add(m);
  return [...out].sort((a, b) => a - b);
}

function bloqueado(
  regras: RegrasDeReserva,
  data: string,
  inicio: number,
  fim: number,
): boolean {
  return (regras.bloqueios ?? []).some((b) => {
    if (b.data !== data) return false;
    const a = minutos(b.inicio) ?? 0;
    let z = minutos(b.fim) ?? 2880;
    if (z <= a) z += 1440;
    return inicio < z && a < fim;
  });
}

/**
 * Escolhe as mesas para um grupo: a menor mesa em que todos cabem; se não houver,
 * o conjunto de mesas unidas com menos lugares sobrando (e, no empate, menos mesas).
 */
export function alocarMesas(
  livres: Mesa[],
  pessoas: number,
  ambiente?: string,
  maxMesas = 4,
): string[] | null {
  const candidatas = livres.filter((m) => !ambiente || m.ambiente === ambiente);
  const unica = candidatas
    .filter((m) => m.lugares >= pessoas)
    .sort((a, b) => a.lugares - b.lugares || a.id.localeCompare(b.id))[0];
  if (unica) return [unica.id];
  const porId = new Map(candidatas.map((m) => [m.id, m]));
  const vizinhas = (m: Mesa) => {
    const v = new Set(m.juntaCom ?? []);
    for (const o of candidatas) if (o.juntaCom?.includes(m.id)) v.add(o.id);
    return [...v].filter((id) => porId.has(id));
  };
  let melhor: { ids: string[]; lugares: number } | null = null;
  const vistos = new Set<string>();
  const crescer = (ids: string[], lugares: number) => {
    const chave = [...ids].sort().join("|");
    if (vistos.has(chave)) return;
    vistos.add(chave);
    if (lugares >= pessoas) {
      if (
        !melhor ||
        lugares < melhor.lugares ||
        (lugares === melhor.lugares && ids.length < melhor.ids.length)
      )
        melhor = { ids: [...ids].sort(), lugares };
      return;
    }
    if (ids.length >= maxMesas) return;
    for (const id of ids)
      for (const v of vizinhas(porId.get(id)!))
        if (!ids.includes(v))
          crescer([...ids, v], lugares + porId.get(v)!.lugares);
  };
  for (const m of candidatas) crescer([m.id], m.lugares);
  return melhor ? (melhor as { ids: string[] }).ids : null;
}

/** Mesas livres para chegar em `inicio`, considerando a folga entre reservas. */
export function mesasLivres(
  regras: RegrasDeReserva,
  reservas: Reserva[],
  data: string,
  inicio: number,
): Mesa[] {
  const fim = inicio + regras.duracaoMin;
  const ocupadas = new Set<string>();
  for (const r of reservas) {
    if (r.data !== data || !seguraMesa(r)) continue;
    if (
      inicio < r.fimMin + regras.intervaloMin &&
      r.inicioMin < fim + regras.intervaloMin
    )
      for (const m of r.mesas) ocupadas.add(m);
  }
  return regras.mesas.filter((m) => !ocupadas.has(m.id));
}

function pessoasNoSalao(
  regras: RegrasDeReserva,
  reservas: Reserva[],
  data: string,
  inicio: number,
): number {
  const fim = inicio + regras.duracaoMin;
  return reservas
    .filter(
      (r) =>
        r.data === data &&
        seguraMesa(r) &&
        inicio < r.fimMin &&
        r.inicioMin < fim,
    )
    .reduce((s, r) => s + r.pessoas, 0);
}

export type Pedido = { data: string; pessoas: number; ambiente?: string };

export function disponibilidade(
  loja: Loja,
  reservas: Reserva[],
  p: Pedido,
  agora: Date,
  diasFechados: string[],
): Horario[] {
  const regras = loja.reservas;
  if (!regras?.ativa) return [];
  const daLoja = reservas.filter((r) => r.lojaId === loja.id);
  const local = relogioLocal(agora, loja.fusoHorario);
  const limite = new Date(
    Date.parse(`${local.data}T12:00:00Z`) +
      regras.antecedenciaMaxDias * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  return horariosDoDia(loja, regras, p.data, diasFechados).map((inicioMin) => {
    const base = { hora: hhmm(inicioMin), inicioMin };
    if (
      p.data < local.data ||
      (p.data === local.data && inicioMin <= local.minuto)
    )
      return { ...base, disponivel: false, motivo: "passou" as const };
    if (
      p.data > limite ||
      (p.data === local.data &&
        inicioMin < local.minuto + regras.antecedenciaMinMin)
    )
      return { ...base, disponivel: false, motivo: "antecedencia" as const };
    if (bloqueado(regras, p.data, inicioMin, inicioMin + regras.duracaoMin))
      return { ...base, disponivel: false, motivo: "bloqueado" as const };
    const cheio =
      regras.limiteSimultaneo != null &&
      pessoasNoSalao(regras, daLoja, p.data, inicioMin) + p.pessoas >
        regras.limiteSimultaneo;
    if (
      cheio ||
      !alocarMesas(
        mesasLivres(regras, daLoja, p.data, inicioMin),
        p.pessoas,
        p.ambiente,
      )
    )
      return { ...base, disponivel: false, motivo: "lotado" as const };
    return { ...base, disponivel: true };
  });
}

export const ambientes = (regras: RegrasDeReserva | undefined) => [
  ...new Set(
    (regras?.mesas ?? [])
      .map((m) => m.ambiente)
      .filter((a): a is string => !!a),
  ),
];

export type DadosDaReserva = Pedido & {
  lojaId: string;
  hora: string;
  nome: string;
  telefone: string;
  motivo?: string;
  observacoes?: string;
  aceite: boolean;
};
export const LIMITES_RESERVA = { nome: 120, observacoes: 1000, motivo: 60 };
export const soDigitos = (t: string) => String(t ?? "").replace(/\D/g, "");

/** Valida os dados e, se há vaga, devolve as mesas e o intervalo. Senão, a mensagem para o cliente. */
export function prepararReserva(
  loja: Loja | undefined,
  reservas: Reserva[],
  d: DadosDaReserva,
  agora: Date,
  diasFechados: string[],
):
  | {
      ok: true;
      mesas: string[];
      inicioMin: number;
      fimMin: number;
      telefone: string;
    }
  | { ok: false; campo: string; mensagem: string } {
  const erro = (campo: string, mensagem: string) => ({
    ok: false as const,
    campo,
    mensagem,
  });
  const regras = loja?.reservas;
  if (!loja || !regras?.ativa)
    return erro("loja", "Esta unidade não está aceitando reservas pelo site.");
  if (!Number.isInteger(d.pessoas) || d.pessoas < 1)
    return erro("pessoas", "Informe quantas pessoas vêm.");
  if (d.pessoas > regras.grupoMaximo)
    return erro(
      "pessoas",
      `Para grupos acima de ${regras.grupoMaximo} pessoas, fale com a gente para combinarmos.`,
    );
  if (!dataValida(d.data)) return erro("data", "Escolha o dia.");
  if (d.ambiente && !ambientes(regras).includes(d.ambiente))
    return erro("ambiente", "Escolha o ambiente.");
  if (d.nome.trim().length < 3 || d.nome.length > LIMITES_RESERVA.nome)
    return erro("nome", "Escreva o seu nome completo.");
  const telefone = soDigitos(d.telefone);
  if (telefone.length < 10 || telefone.length > 11)
    return erro("telefone", "Confira o WhatsApp, com DDD.");
  if ((d.observacoes ?? "").length > LIMITES_RESERVA.observacoes)
    return erro("observacoes", "O texto ficou longo demais.");
  if (!d.aceite) return erro("aceite", "É preciso aceitar os combinados.");
  const h = disponibilidade(loja, reservas, d, agora, diasFechados).find(
    (x) => x.hora === d.hora,
  );
  if (!h) return erro("hora", "Escolha o horário.");
  if (!h.disponivel)
    return erro(
      "hora",
      h.motivo === "lotado"
        ? "Esse horário acabou de lotar. Escolha outro."
        : "Esse horário não está mais disponível. Escolha outro.",
    );
  const daLoja = reservas.filter((r) => r.lojaId === loja.id);
  // Uma pessoa não segura dois horários no mesmo dia.
  if (
    daLoja.some(
      (r) => r.data === d.data && r.telefone === telefone && seguraMesa(r),
    )
  )
    return erro(
      "telefone",
      "Já existe uma reserva com este WhatsApp neste dia. Acompanhe pelo código que você recebeu.",
    );
  const mesas = alocarMesas(
    mesasLivres(regras, daLoja, d.data, h.inicioMin),
    d.pessoas,
    d.ambiente,
  )!;
  return {
    ok: true,
    mesas,
    inicioMin: h.inicioMin,
    fimMin: h.inicioMin + regras.duracaoMin,
    telefone,
  };
}

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O e 1/I, que se confundem
export function gerarCodigo(
  sorteio: (n: number) => number,
  tamanho = 8,
): string {
  let c = "";
  for (let i = 0; i < tamanho; i++) c += ALFABETO[sorteio(ALFABETO.length)];
  return c;
}

/** O que o cliente pode ver ao acompanhar: nada que identifique além do primeiro nome. */
export function visaoPublica(r: Reserva) {
  return {
    codigo: r.codigo,
    lojaId: r.lojaId,
    data: r.data,
    hora: r.hora,
    pessoas: r.pessoas,
    ambiente: r.ambiente,
    status: r.status,
    primeiroNome: r.nome.trim().split(/\s+/)[0],
  };
}

export const ROTULO_STATUS: Record<StatusDaReserva, string> = {
  solicitada: "Recebida, aguardando confirmação",
  confirmada: "Confirmada",
  cancelada: "Cancelada",
  compareceu: "Concluída",
  nao_compareceu: "Não compareceu",
};

/** O cliente só cancela o que ainda vai acontecer. */
export function podeCancelar(r: Reserva, loja: Loja, agora: Date): boolean {
  if (r.status !== "solicitada" && r.status !== "confirmada") return false;
  const l = relogioLocal(agora, loja.fusoHorario);
  return r.data > l.data || (r.data === l.data && r.inicioMin > l.minuto);
}
