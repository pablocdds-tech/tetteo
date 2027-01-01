import type { SituacaoDaFatura } from "../../schemas/cartoes";

/** A situação da fatura em texto (a cor só acompanha). */
export const ETIQUETA_DA_FATURA: Record<
  SituacaoDaFatura,
  { tom: "info" | "aviso" | "ok"; texto: string; explicacao: string }
> = {
  ABERTA: {
    tom: "info",
    texto: "Aberta",
    explicacao: "Ainda recebe compras até o fechamento.",
  },
  FECHADA: {
    tom: "aviso",
    texto: "Fechada",
    explicacao: "Passou do fechamento e tem saldo a pagar.",
  },
  PAGA: { tom: "ok", texto: "Paga", explicacao: "O pagamento cobre o total." },
};
