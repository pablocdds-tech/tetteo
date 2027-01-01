"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import {
  definirApresentacaoAtiva,
  salvarApresentacao,
  salvarOrdemNaContagem,
} from "./services/apresentacoes";

/** As ações da tela "Como este insumo é contado". Objetos entram, objetos saem. */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

export type RespostaDaApresentacao = { ok: true } | { ok: false; erro: string };

const id = z.string().min(1).max(40);

const esquemaDaApresentacao = z.object({
  id: id.nullable(),
  nome: z.string().max(80),
  fator: z.string().max(20),
  usoNaCompra: z.boolean(),
  usoNaContagem: z.boolean(),
  ordem: z.number().int().min(0).max(999),
});

async function executar(
  insumoId: string,
  operacao: (
    contexto: NonNullable<Awaited<ReturnType<typeof obterContexto>>>,
  ) => Promise<unknown>,
): Promise<RespostaDaApresentacao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (!id.safeParse(insumoId).success) {
    return { ok: false, erro: "Insumo não informado." };
  }
  try {
    await operacao(contexto);
    revalidatePath(`/estoque/insumos/${insumoId}`);
    revalidatePath("/estoque");
    revalidatePath("/estoque/insumos");
    return { ok: true };
  } catch (erro) {
    return {
      ok: false,
      erro: erro instanceof Error ? erro.message : "Não deu para salvar.",
    };
  }
}

export async function salvarApresentacaoAcao(
  insumoId: string,
  dados: unknown,
): Promise<RespostaDaApresentacao> {
  const analise = esquemaDaApresentacao.safeParse(dados);
  if (!analise.success) {
    return { ok: false, erro: "Confira o nome, a quantidade e a ordem." };
  }
  return executar(insumoId, (contexto) =>
    salvarApresentacao(contexto, insumoId, analise.data),
  );
}

export async function definirApresentacaoAtivaAcao(
  insumoId: string,
  apresentacaoId: string,
  ativo: boolean,
): Promise<RespostaDaApresentacao> {
  if (!id.safeParse(apresentacaoId).success || typeof ativo !== "boolean") {
    return { ok: false, erro: "Apresentação não informada." };
  }
  return executar(insumoId, (contexto) =>
    definirApresentacaoAtiva(contexto, insumoId, apresentacaoId, ativo),
  );
}

export async function salvarOrdemNaContagemAcao(
  insumoId: string,
  ordens: unknown,
): Promise<RespostaDaApresentacao> {
  const analise = z
    .array(
      z.object({
        localId: id,
        ordem: z.number().int().min(0).max(9999).nullable(),
      }),
    )
    .max(100)
    .safeParse(ordens);
  if (!analise.success) {
    return { ok: false, erro: "A ordem precisa ser um número de 0 a 9999." };
  }
  return executar(insumoId, (contexto) =>
    salvarOrdemNaContagem(contexto, insumoId, analise.data),
  );
}
