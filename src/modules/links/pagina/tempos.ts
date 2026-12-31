import {
  calcularMetricas,
  type MetricasDaLoja,
  type PedidoEvento,
} from "./metricas";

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
