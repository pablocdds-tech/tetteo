/**
 * O CARDÁPIO QUE VEM DE FORA, no vocabulário do Tetteo.
 *
 * O conector traduz o formato do fornecedor para estes tipos; o PDV só conhece
 * o resultado. Nenhum dos dois lados importa o outro.
 */
export type OpcaoExterna = { id: string; nome: string; precoCentavos: number };

export type GrupoExterno = {
  id: string;
  nome: string;
  minimo: number;
  maximo: number;
  calculo: "SOMA" | "MEDIA";
  opcoes: OpcaoExterna[];
};

export type ProdutoExterno = {
  /** Identidade estável na origem: sobrevive a mudança de nome e de preço. */
  origem: string;
  nome: string;
  categoria: string;
  precoCentavos: number;
  grupos: GrupoExterno[];
  /** Por que o PDV não consegue vender este produto como a origem vende. */
  impedimento: string | null;
};

/** Marca os grupos e as opções que pertencem à origem, e não a quem editou. */
export const PREFIXO_EXTERNO = "ext:";

/**
 * Texto e foto de um produto (pela identidade na origem) ou de um sabor (pelo
 * nome, que é o que ele tem em comum entre os tamanhos).
 */
export type AparenciaExterna = {
  de: { origem: string } | { opcao: string };
  descricao: string;
  foto: string | null;
};
