import type { ReactNode } from "react";

/** Um pedido sendo montado ao lado de uma conversa. */
export type OpenOrder = {
  conversationId: string;
  customerId: string;
  customerName: string;
};

/** A tela de pedido é do PDV; quem junta os dois Apps é a rota. */
export type RenderOrder = (input: {
  customerId: string;
  onClose: () => void;
  /** Pedido concluído ou guardado: a coluna fecha e a mensagem fica. */
  onDone: (message: string) => void;
}) => ReactNode;

export const orderOf = (orders: OpenOrder[], conversationId: string) =>
  orders.find((order) => order.conversationId === conversationId);

export const openOrder = (orders: OpenOrder[], order: OpenOrder) =>
  orderOf(orders, order.conversationId) ? orders : [...orders, order];

export const closeOrder = (orders: OpenOrder[], conversationId: string) =>
  orders.filter((order) => order.conversationId !== conversationId);

/**
 * A conversa escolhida depois que a lista atualiza. Com pedido aberto ela não
 * muda: responder já tira a conversa do filtro "Novas", e pular para outro
 * cliente no meio do pedido faria anotar o item na conversa errada.
 */
export function nextSelection(
  selected: string,
  items: { id: string }[],
  orders: OpenOrder[],
) {
  if (orderOf(orders, selected) || items.some((item) => item.id === selected))
    return selected;
  return items[0]?.id ?? "";
}
