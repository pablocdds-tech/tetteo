/**
 * Quem escolhe no instante em que a tela abre dispara a escolha ainda vazia, e
 * vazio viraria zero minuto: "voltar a receber" no lugar de pausar.
 */
export function escolhaDePausa(valor: string): number | "HOJE" | null {
  if (valor === "HOJE") return valor;
  return Number(valor) || null;
}

/** Sempre a partir do que o servidor gravou. */
export const avisoDaPausa = (ate: string | null) =>
  ate
    ? "Pedidos pausados. O cliente vê o cardápio, mas não consegue enviar."
    : "Pedidos liberados de novo.";
