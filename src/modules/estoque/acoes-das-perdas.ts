"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import { MOTIVOS_DE_PERDA, montarMotivo } from "./schemas/perdas";
import { registrarSaida } from "./services/movimentos";

/**
 * A AÇÃO DA PERDA RÁPIDA.
 *
 * Recebe um objeto do aparelho de quem está na cozinha, com a quantidade já
 * em milésimos e uma chave gerada lá. A chave vai até o serviço: a mesma
 * perda enviada duas vezes (dedo nervoso, sinal que cai e volta) baixa o
 * estoque uma vez só.
 */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

const esquemaDaPerda = z
  .object({
    chave: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/),
    insumoId: z.string().min(1).max(40),
    localId: z.string().min(1).max(40),
    tipo: z.enum(["PERDA", "QUEBRA", "CONSUMO_INTERNO", "DOACAO"]),
    milesimos: z.number().int().min(1).max(999_999_999),
    motivo: z.enum(MOTIVOS_DE_PERDA),
    observacao: z.string().max(160).nullable(),
  })
  .refine(
    (d) => d.motivo !== "Outro" || (d.observacao ?? "").trim().length >= 3,
    {
      message: 'Em "Outro", escreva o que aconteceu.',
    },
  );

export type RespostaDaPerda =
  { ok: true; repetida: boolean } | { ok: false; erro: string };

export async function registrarPerdaAcao(
  dados: unknown,
): Promise<RespostaDaPerda> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = esquemaDaPerda.safeParse(dados);
  if (!analise.success) {
    return {
      ok: false,
      erro:
        analise.error.issues[0]?.code === "custom"
          ? analise.error.issues[0].message
          : "Confira o produto, a quantidade e o motivo.",
    };
  }
  const perda = analise.data;

  try {
    const { repetida } = await registrarSaida(contexto, {
      insumoId: perda.insumoId,
      localId: perda.localId,
      tipo: perda.tipo,
      quantidade: perda.milesimos / 1000,
      motivo: montarMotivo(perda.motivo, perda.observacao),
      ocorridoEm: new Date(),
      chave: perda.chave,
    });
    revalidatePath("/estoque");
    revalidatePath("/estoque/perdas");
    revalidatePath("/estoque/movimentos");
    return { ok: true, repetida };
  } catch (erro) {
    return {
      ok: false,
      erro: erro instanceof Error ? erro.message : "Não deu para registrar.",
    };
  }
}
