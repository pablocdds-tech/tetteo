"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import { baixarLote, registrarLote } from "./services/validades";

/**
 * AS AÇÕES DA VALIDADE: anotar um lote e dar baixa nele.
 *
 * Dar baixa NÃO mexe no estoque — só tira o lote da lista. O descarte se
 * registra como perda, na tela de perdas.
 */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

export type RespostaDaValidade = { ok: true } | { ok: false; erro: string };

const id = z.string().min(1).max(40);

function comoErro(erro: unknown): RespostaDaValidade {
  if (erro instanceof Error && !erro.name.startsWith("PrismaClient")) {
    return { ok: false, erro: erro.message };
  }
  console.error("validade:", erro);
  return { ok: false, erro: "Não deu para salvar agora. Tente de novo." };
}

function revalidar() {
  revalidatePath("/estoque");
  revalidatePath("/estoque/validades");
}

const esquemaDoLote = z.object({
  insumoId: id,
  localId: id.nullable(),
  milesimos: z.number().int().min(1).max(999_999_999),
  venceEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observacao: z.string().max(160).nullable(),
});

export async function registrarLoteAcao(
  dados: unknown,
): Promise<RespostaDaValidade> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  const analise = esquemaDoLote.safeParse(dados);
  if (!analise.success) {
    return { ok: false, erro: "Confira o produto, a quantidade e a data." };
  }
  try {
    await registrarLote(contexto, analise.data);
    revalidar();
    return { ok: true };
  } catch (erro) {
    return comoErro(erro);
  }
}

export async function baixarLoteAcao(
  loteId: string,
  motivo: unknown,
): Promise<RespostaDaValidade> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  const analise = z.enum(["USADO", "DESCARTADO", "ERRO"]).safeParse(motivo);
  if (!id.safeParse(loteId).success || !analise.success) {
    return { ok: false, erro: "Lote não informado." };
  }
  try {
    await baixarLote(contexto, loteId, analise.data);
    revalidar();
    return { ok: true };
  } catch (erro) {
    return comoErro(erro);
  }
}
