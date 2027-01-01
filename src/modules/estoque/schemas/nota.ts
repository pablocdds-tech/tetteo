import { z } from "zod";

import {
  custoUnitarioDe,
  emCentavos,
  emCustoExato,
  emMilesimos,
  multiplicarPorFator,
} from "@/lib/exato";

import { lerDataLocal } from "@/lib/data";
import { lerNumeroBr, numeroBr } from "@/lib/numero";

import { lerDia } from "./validade";

/**
 * A validação da nota de entrada.
 *
 * Duas decisões que vêm do papel, não do banco:
 *
 *   1. O item é digitado com a QUANTIDADE e o VALOR TOTAL da linha, não com o
 *      preço unitário. É o total que precisa bater com o rodapé da nota; o
 *      unitário o sistema calcula. Pedir os dois convida a divergência de
 *      centavo que ninguém consegue explicar depois.
 *   2. A quantidade é digitada COMO ESTÁ NA NOTA — "2", de duas caixas. A
 *      conversão para quilo é do sistema, com o fator guardado junto.
 */

export const esquemaNota = z.object({
  fornecedor: z
    .string()
    .trim()
    .min(2, "Informe o fornecedor.")
    .max(120, "O nome está longo demais."),

  numero: z.string().trim().max(30).optional(),
  serie: z.string().trim().max(10).optional(),

  // `lerDataLocal`, nunca `new Date`: a data pura do campo seria lida como
  // UTC e a nota de hoje entraria com a data de ontem.
  recebidaEm: z
    .string()
    .trim()
    .min(1, "Informe quando a mercadoria chegou.")
    .refine((v) => lerDataLocal(v) !== null, { message: "Data inválida." })
    .transform((v) => lerDataLocal(v)!),

  localDestinoId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null)),

  observacao: z.string().trim().max(300).optional(),
});

export type DadosNota = z.infer<typeof esquemaNota>;

export const esquemaItem = z
  .object({
    insumoId: z.string().trim().min(1, "Escolha o insumo."),

    /** Como está escrito na nota: "2", de duas caixas. */
    quantidadeNota: numeroBr("a quantidade").refine((n) => n > 0, {
      message: "A quantidade precisa ser maior que zero.",
    }),

    /** Nome da embalagem, quando a nota veio em caixa/fardo/saco. */
    embalagemNome: z.string().trim().max(40).optional(),

    /** Quantas unidades-base cabem na embalagem. 1 = veio na unidade base. */
    fatorConversao: numeroBr("o conteúdo da embalagem"),

    /** O valor total da LINHA, como no papel. */
    valorTotal: numeroBr("o valor").refine((n) => n > 0, {
      message: "O valor precisa ser maior que zero.",
    }),

    /** Guardar esta embalagem no insumo, para a próxima nota já vir pronta. */
    salvarEmbalagem: z.boolean().default(false),

    /**
     * Até quando a mercadoria vale ("AAAA-MM-DD"), como está na embalagem.
     * Opcional: em branco é "não olhei a data", e nenhum lote é criado.
     */
    venceEm: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || lerDia(v) !== null, {
        message: "Data de validade inválida.",
      }),
  })
  .superRefine((dados, ctx) => {
    if (dados.fatorConversao <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["fatorConversao"],
        message: "O conteúdo da embalagem precisa ser maior que zero.",
      });
    }
    if (dados.salvarEmbalagem && !dados.embalagemNome) {
      ctx.addIssue({
        code: "custom",
        path: ["embalagemNome"],
        message: "Dê um nome à embalagem para poder guardá-la.",
      });
    }
  });

export type DadosItem = z.infer<typeof esquemaItem>;

// ---------------------------------------------------------------------------
// A PRÉVIA DO ITEM
// ---------------------------------------------------------------------------

export type PreviaDoItem = {
  /** Quanto entra no estoque, em milésimos da unidade base. */
  baseMilesimos: number;
  /** Custo por unidade base (4 casas). `null` sem valor informado. */
  custoUnitarioExato: number | null;
};

/**
 * O que a tela mostra ANTES de gravar: "Entram 25 kg a R$ 11,56/kg".
 *
 * Lê os três campos com o MESMO leitor do servidor (`lerNumeroBr`) — e é isso
 * que a prévia antiga não fazia. Ela tinha um leitor próprio, que apagava
 * todo ponto como se fosse milhar: o fator "2.5" virava 25, e 10 peças de
 * 2,5 kg por R$ 289 apareciam como "250 kg a R$ 1,156/kg" enquanto o banco
 * gravava os 25 kg a R$ 11,56 corretos. Uma prévia que discorda do que é
 * gravado é pior do que prévia nenhuma: ensina a desconfiar do número certo.
 *
 * `null` quando ainda não há o que mostrar (campo vazio, ilegível ou zero).
 */
export function previaDoItem(
  quantidade: string,
  fator: string,
  valorTotal: string,
): PreviaDoItem | null {
  const quantidadeLida = lerNumeroBr(quantidade);
  if (!quantidadeLida || quantidadeLida <= 0) return null;

  // Fator vazio ou ilegível vale 1, como no servidor ("veio na unidade base").
  const fatorLido = lerNumeroBr(fator);
  const fatorExato =
    fatorLido && fatorLido > 0 ? emCustoExato(fatorLido) : 10_000;

  const baseMilesimos = multiplicarPorFator(
    emMilesimos(quantidadeLida),
    fatorExato,
  );
  if (baseMilesimos <= 0) return null;

  const valorLido = lerNumeroBr(valorTotal);
  return {
    baseMilesimos,
    custoUnitarioExato:
      valorLido && valorLido > 0
        ? custoUnitarioDe(emCentavos(valorLido), baseMilesimos)
        : null,
  };
}
