import { z } from "zod";

import { lerDataLocal } from "@/lib/data";
import { lerNumeroBr, numeroBrOpcional } from "@/lib/numero";

/**
 * A validação da contagem.
 *
 * A mesma definição vale no formulário e no servidor — uma regra só, escrita
 * uma vez, sem risco de o navegador aceitar o que o servidor recusa.
 */

export const esquemaNovaContagem = z.object({
  /**
   * O momento que a contagem REPRESENTA, não o momento em que foi digitada.
   * Você conta segunda de manhã o estoque que fechou domingo à noite — e é a
   * noite de domingo que delimita o período do CMV.
   */
  referencia: z
    .string()
    .trim()
    .min(1, "Informe a data e a hora da contagem.")
    .refine((v) => lerDataLocal(v) !== null, { message: "Data inválida." })
    .transform((v) => lerDataLocal(v)!),

  descricao: z
    .string()
    .trim()
    .max(80, "A descrição está longa demais.")
    .optional(),

  /** Vazio significa contagem cheia — todos os insumos ativos. */
  categorias: z.array(z.string().trim().min(1)).default([]),

  /** O lugar contado. Vazio é a loja inteira. */
  localId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null)),
});

export type DadosNovaContagem = z.infer<typeof esquemaNovaContagem>;

/**
 * Uma quantidade digitada na folha de contagem.
 *
 * Opcional de propósito: em branco é "não contei", zero é "acabou". O CMV
 * trata os dois de forma oposta.
 */
export const esquemaQuantidade = numeroBrOpcional("a quantidade");

const idOpcional = z
  .string()
  .trim()
  .max(40)
  .optional()
  .transform((v) => (v ? v : null));

/**
 * Um limite de tolerância digitado: vazio é "sem limite" (`null`), e zero é
 * um limite de verdade ("qualquer diferença pede explicação").
 */
function tolerancia(rotulo: string, maximo: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((texto, ctx) => {
      if (!texto) return null;
      const numero = lerNumeroBr(texto);
      if (numero === undefined || numero === null || numero < 0) {
        ctx.addIssue({
          code: "custom",
          message: `Informe ${rotulo} como número, com vírgula nos decimais.`,
        });
        return z.NEVER;
      }
      if (numero > maximo) {
        ctx.addIssue({ code: "custom", message: "Valor grande demais." });
        return z.NEVER;
      }
      return numero;
    });
}

export const esquemaRotina = z
  .object({
    nome: z
      .string()
      .trim()
      .min(2, "Dê um nome à rotina — ele aparece na lista de cobrança.")
      .max(80, "O nome está longo demais."),
    recorrencia: z.enum(["DIARIA", "SEMANAL", "MENSAL"], {
      message: "Escolha a frequência.",
    }),
    diaDaSemana: z.coerce.number().int().min(0).max(6).nullish(),
    diaDoMes: z.coerce
      .number()
      .int()
      .min(1, "O dia do mês vai de 1 a 28.")
      // Até 28: "dia 31" não existe em fevereiro e a rotina sumiria do mês.
      .max(28, "Use até o dia 28 — fevereiro existe.")
      .nullish(),
    horario: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário no formato 07:00.")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    localId: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : null)),
    categorias: z.array(z.string().trim().min(1)).default([]),

    // --- as regras que a rotina passa para cada contagem (jan/2027) -------
    // Todas opcionais: uma rotina criada só com nome e frequência continua
    // valendo, com os padrões de sempre (cega, obrigatória, sem tolerância).
    responsavelId: idOpcional,
    conferenteId: idOpcional,
    /** Até que horas a contagem do dia precisa ser enviada. */
    horarioLimite: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário no formato 10:00.")
      .optional()
      .or(z.literal("").transform(() => undefined)),
    obrigatoria: z.boolean().default(true),
    /** Cega: quem conta não vê o saldo esperado. */
    cega: z.boolean().default(true),
    /** "5" = 5%. Diferença maior que isso pede justificativa na conferência. */
    toleranciaPercentual: tolerancia("a tolerância em %", 100),
    /** Em reais. Vale junto com a percentual: basta estourar uma. */
    toleranciaValor: tolerancia("a tolerância em R$", 1_000_000),
    /** Produtos escolhidos à mão. Com eles, a folha é exatamente eles. */
    insumoIds: z.array(z.string().trim().min(1).max(40)).max(500).default([]),
  })
  .superRefine((dados, ctx) => {
    if (
      dados.responsavelId &&
      dados.conferenteId &&
      dados.responsavelId === dados.conferenteId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["conferenteId"],
        message:
          "Quem confere precisa ser outra pessoa — conferir a própria contagem não é conferência.",
      });
    }
    if (dados.recorrencia === "SEMANAL" && dados.diaDaSemana == null) {
      ctx.addIssue({
        code: "custom",
        path: ["diaDaSemana"],
        message: "Escolha o dia da semana.",
      });
    }
    if (dados.recorrencia === "MENSAL" && dados.diaDoMes == null) {
      ctx.addIssue({
        code: "custom",
        path: ["diaDoMes"],
        message: "Escolha o dia do mês.",
      });
    }
  });

export type DadosRotina = z.infer<typeof esquemaRotina>;
