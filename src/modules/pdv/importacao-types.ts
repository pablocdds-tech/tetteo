import type { ItemImportacao } from "./schemas/importacao";

export type ItemConferido = ItemImportacao & { assinatura: string };
export type ImportacaoConferida = {
  itens: ItemConferido[];
  sairam: string[];
};
export type ResultadoConferencia = {
  erro?: string;
  conferencia?: ImportacaoConferida;
};
export type ResultadoImportacao = { erro?: string; ok?: string };
