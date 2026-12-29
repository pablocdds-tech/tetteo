/**
 * RATEIO CONTÁBIL — divide um lançamento entre vários centros de custo.
 *
 * Funções puras, sem banco. Trabalham em CENTAVOS inteiros, pelo mesmo motivo
 * que o resto do módulo: dividir em casas decimais apaga centavos no caminho,
 * e o centavo que sumiu vira divergência mensal com o boleto do fornecedor.
 *
 * ---------------------------------------------------------------------------
 * PONTOS-BASE EM VEZ DE PORCENTAGEM.
 *
 * 70% é "70 pontos de 100", e 0,1% já pede casa decimal. Em pontos-base,
 * 100% são 10 000 e 0,01% é 1 ponto, tudo inteiro. Isso dá ao usuário a
 * granularidade que ele precisa (um aluguel rateado em 33,33% / 33,33% /
 * 33,34% é 3333 / 3333 / 3334) sem nunca convidar a conta a sair do inteiro.
 *
 * A soma das linhas precisa dar 10 000 EXATO. 9999 ou 10001 seriam uma regra
 * silenciosa de descartar ou duplicar um centavo em todo lançamento futuro,
 * e o erro só apareceria quando o contador tentasse fechar o DRE.
 * ---------------------------------------------------------------------------
 */

import { z } from "zod";

export const PONTOS_BASE_TOTAIS = 10_000;

const nomeDaRegra = z
  .string()
  .trim()
  .min(2, "Dê um nome à regra, com pelo menos duas letras.")
  .max(80, "O nome da regra fica melhor curto: até 80 letras.");

const linhaDaRegra = z.object({
  centroCustoId: z.string().min(1, "Escolha um centro de custo."),
  pontosBase: z
    .number()
    .int("Pontos-base vai sempre em inteiro (10 000 = 100%).")
    .positive("Cada linha pede uma fatia maior que zero."),
});

export const regraDeRateio = z
  .object({
    id: z.string().optional(),
    nome: nomeDaRegra,
    ativa: z.boolean().default(true),
    linhas: z
      .array(linhaDaRegra)
      .min(2, "O rateio só faz sentido com pelo menos dois centros."),
  })
  .superRefine((valor, ctx) => {
    const soma = valor.linhas.reduce((s, l) => s + l.pontosBase, 0);
    if (soma !== PONTOS_BASE_TOTAIS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["linhas"],
        message: `A soma precisa dar 100% exato (10 000 pontos). Agora dá ${soma}.`,
      });
    }
    const centros = new Set<string>();
    valor.linhas.forEach((linha, i) => {
      if (centros.has(linha.centroCustoId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["linhas", i, "centroCustoId"],
          message: "O mesmo centro aparece duas vezes na regra.",
        });
      }
      centros.add(linha.centroCustoId);
    });
  });

export type RegraDeRateio = z.infer<typeof regraDeRateio>;

/**
 * As fatias de um valor, em centavos exatos, pela regra.
 *
 * Determinístico: a mesma entrada dá sempre a mesma saída.
 *
 * Como preserva centavos: cada linha ganha a parte inteira
 * `floor(valor * pontosBase / 10000)`. O que sobrar é 1 centavo em cada uma
 * das PRIMEIRAS linhas (pela ordem do array), um centavo de cada vez. É a
 * mesma lógica de [dinheiro.ts dividirEmParcelas]: nunca joga centavo fora
 * e nunca empilha a diferença toda na última, que produziria uma linha
 * visivelmente diferente das outras.
 *
 * Trabalha com sinal: valor negativo (devolução, estorno) distribui a
 * sobra da mesma forma, preservando o sinal em cada fatia.
 */
export function ratearCentavos(
  valorCentavos: number,
  linhas: { centroCustoId: string; pontosBase: number }[],
): { centroCustoId: string; centavos: number }[] {
  if (linhas.length === 0) return [];
  const soma = linhas.reduce((s, l) => s + l.pontosBase, 0);
  if (soma !== PONTOS_BASE_TOTAIS) {
    throw new Error(
      `A regra não fecha em 100%: soma ${soma}, precisa de ${PONTOS_BASE_TOTAIS}.`,
    );
  }

  const sinal = valorCentavos < 0 ? -1 : 1;
  const absoluto = Math.abs(valorCentavos);

  // Parte inteira por linha — floor para nunca passar do total original.
  const bases = linhas.map((l) =>
    Math.floor((absoluto * l.pontosBase) / PONTOS_BASE_TOTAIS),
  );
  let resto = absoluto - bases.reduce((s, b) => s + b, 0);

  // Resto para as PRIMEIRAS (mesma convenção do dividirEmParcelas).
  for (let i = 0; resto > 0 && i < bases.length; i += 1, resto -= 1) {
    bases[i] += 1;
  }

  return linhas.map((l, i) => ({
    centroCustoId: l.centroCustoId,
    centavos: sinal * bases[i],
  }));
}

/**
 * Lançamento aceita `centroCustoId` OU `regraRateioId`, nunca os dois.
 *
 * Com os dois preenchidos, o DRE não saberia se somar pelo centro único
 * (ignorando as linhas da regra) ou pelas linhas (ignorando o centro),
 * e o relatório silenciosamente contaria errado para alguém. Melhor
 * recusar antes de salvar e deixar o usuário escolher.
 */
export function validarMutexCentroEregra(dados: {
  centroCustoId?: string | null;
  regraRateioId?: string | null;
}): void {
  if (dados.centroCustoId && dados.regraRateioId) {
    throw new Error(
      "Escolha centro único ou regra de rateio, não os dois no mesmo lançamento.",
    );
  }
}
