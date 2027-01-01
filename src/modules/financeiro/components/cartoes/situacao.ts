import type { SituacaoDaFatura } from "../../schemas/cartoes";

/** A situação da fatura em texto (a cor só acompanha). */
export const ETIQUETA_DA_FATURA: Record<
  SituacaoDaFatura,
  { tom: "info" | "aviso" | "ok"; texto: string }
> = {
  ABERTA: { tom: "info", texto: "Aberta" },
  FECHADA: { tom: "aviso", texto: "Fechada" },
  PAGA: { tom: "ok", texto: "Paga" },
};
