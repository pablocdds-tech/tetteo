/** Formas de pagar na entrega ou na retirada. Usado também no navegador. */
export const FORMAS_ONLINE = ["PIX", "CREDITO", "DEBITO", "DINHEIRO"] as const;
export type FormaOnline = (typeof FORMAS_ONLINE)[number];
export const NOME_FORMA: Record<FormaOnline, string> = {
  PIX: "Pix",
  CREDITO: "cartão de crédito",
  DEBITO: "cartão de débito",
  DINHEIRO: "dinheiro",
};
