import {
  calcularMetricas,
  type MetricasDaLoja,
  type PedidoEvento,
} from "./metricas";

/**
 * Do pedido do Cardápio Web só interessam situação e horários. Nome, telefone,
 * endereço, itens e valores nunca são lidos nem guardados.
 */
export type PedidoLido = {
  id: string;
  situacao: string;
  tipo: PedidoEvento["tipo"];
  agendado: boolean;
  criadoEm: string;
  atualizadoEm: string;
};

const TIPOS: Record<string, PedidoEvento["tipo"]> = {
  delivery: "delivery",
  takeout: "retirada",
};
const data = (v: unknown) =>
  typeof v === "string" && Number.isFinite(Date.parse(v))
    ? new Date(v).toISOString()
    : null;

/** Lança erro se a resposta não for uma lista; pedido isolado malformado é pulado. */
export function lerRespostaDePedidos(corpo: unknown): PedidoLido[] {
  if (!Array.isArray(corpo)) throw new Error("resposta inesperada");
  return corpo.flatMap((p) => {
    if (!p || typeof p !== "object") return [];
    const o = p as Record<string, unknown>;
    const criadoEm = data(o.created_at);
    const atualizadoEm = data(o.updated_at);
    if (
      !Number.isSafeInteger(o.id) ||
      typeof o.status !== "string" ||
      !criadoEm ||
      !atualizadoEm
    )
      return [];
    return [
      {
        id: String(o.id),
        situacao: o.status,
        tipo: TIPOS[String(o.order_type)] ?? "salao",
        // A lista resumida pode não trazer order_timing: a falta dele não prova nada.
        agendado:
          o.order_timing === "scheduled" || o.status === "scheduled_confirmed",
        criadoEm,
        atualizadoEm,
      },
    ];
  });
}

const HORAS_GUARDADAS = 36;

/**
 * A lista só diz a situação atual e quando ela mudou. A hora de cada etapa é
 * anotada na primeira vez que o pedido aparece nela e não muda mais.
 */
export function anotarEtapas(
  guardados: PedidoEvento[],
  lidos: PedidoLido[],
  agora: Date,
): PedidoEvento[] {
  const mapa = new Map(guardados.map((p) => [p.id, { ...p }]));
  for (const l of lidos) {
    const p: PedidoEvento = mapa.get(l.id) ?? {
      id: l.id,
      tipo: l.tipo,
      criadoEm: l.criadoEm,
    };
    // Uma vez agendado, continua: depois a situação muda e a pista some.
    p.agendado ||= l.agendado;
    if (l.situacao === "confirmed") p.aceitoEm ??= l.atualizadoEm;
    if (l.situacao === "ready" || l.situacao === "waiting_to_catch")
      p.prontoEm ??= l.atualizadoEm;
    if (l.situacao === "released") p.saiuEm ??= l.atualizadoEm;
    if (l.situacao === "delivered" || l.situacao === "closed")
      p.entregueEm ??= l.atualizadoEm;
    if (l.situacao === "canceled" || l.situacao === "canceling")
      p.cancelado = true;
    mapa.set(l.id, p);
  }
  const limite = agora.getTime() - HORAS_GUARDADAS * 3_600_000;
  return [...mapa.values()].filter(
    (p) => Date.parse(p.criadoEm ?? "") >= limite,
  );
}

/** Duas baixas quase juntas são alguém dando baixa em sequência na tela, não duas chegadas. */
export const BAIXA_EM_SEQUENCIA_S = 15;

export function semBaixasEmSequencia(pedidos: PedidoEvento[]): PedidoEvento[] {
  const horas = pedidos
    .filter((p) => p.entregueEm && !p.cancelado)
    .map((p) => ({ id: p.id, t: Date.parse(p.entregueEm!) }));
  return pedidos.map((p) => {
    if (!p.entregueEm) return p;
    const t = Date.parse(p.entregueEm);
    const colada = horas.some(
      (h) => h.id !== p.id && Math.abs(h.t - t) <= BAIXA_EM_SEQUENCIA_S * 1000,
    );
    return colada ? { ...p, entregueEm: undefined } : p;
  });
}

/**
 * Média da última hora; com pouco movimento, a média do dia, dita como tal na tela.
 * "Entrega" e "Na sua casa" só saem se a loja confirmou que dá baixa quando o
 * pedido chega ao cliente.
 */
export function medirLoja(
  pedidos: PedidoEvento[],
  agora: Date,
  o: { minutoDoDia: number; baixaNaEntrega: boolean },
): MetricasDaLoja {
  const limpos = semBaixasEmSequencia(pedidos).map((p) => ({
    ...p,
    // Quem não marca "pronto" marca ao menos a saída: a pizza ficou pronta até ali.
    prontoEm: p.prontoEm ?? p.saiuEm,
    entregueEm: o.baixaNaEntrega ? p.entregueEm : undefined,
  }));
  const hora = calcularMetricas(limpos, agora);
  const dia = calcularMetricas(limpos, agora, {
    janelaMin: Math.max(60, o.minutoDoDia),
    atrasoMaximoMin: 90,
  });
  const riqueza = (m: MetricasDaLoja) =>
    m.mostrar
      ? [m.cozinhaMin, m.entregaMin, m.casaMin].filter(Boolean).length
      : 0;
  return riqueza(dia) > riqueza(hora) ? { ...dia, janela: "dia" } : hora;
}
