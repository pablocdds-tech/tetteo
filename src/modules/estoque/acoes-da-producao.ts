"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import { CHAVE_DE_LOTE } from "./schemas/producao";
import { estornarProducao, registrarProducao } from "./services/producao";

/**
 * AS AÇÕES DA PRODUÇÃO.
 *
 * Como as da contagem, recebem OBJETOS e devolvem objetos: o formulário é uma
 * tela viva (linhas que entram e saem, custo recalculado a cada tecla), e não
 * um `<form>` de campos fixos.
 *
 * Tudo o que chega aqui veio de um navegador, então é validado antes de tocar
 * no serviço. Quantidades chegam em MILÉSIMOS, inteiras: a vírgula é resolvida
 * na tela, e o servidor não adivinha o que "1.200" quis dizer.
 */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

export type RespostaDaProducao<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { dados: T }))
  | { ok: false; erro: string };

const id = z.string().min(1).max(40);
const milesimos = z.number().int().min(0).max(999_999_999_999);

const esquemaDaProducao = z.object({
  chave: z.string().regex(CHAVE_DE_LOTE),
  localId: id,
  descricao: z.string().max(120).nullable(),
  observacao: z.string().max(400).nullable(),
  rendimentoEsperadoBps: z.number().int().min(1).max(100_000).nullable(),
  criterio: z.enum(["POR_QUANTIDADE", "POR_PESO"]),
  entradas: z
    .array(
      z.object({
        insumoId: id,
        milesimos: milesimos.min(1),
        perdaMilesimos: milesimos,
      }),
    )
    .min(1)
    .max(30),
  saidas: z
    .array(
      z.object({
        insumoId: id,
        milesimos: milesimos.min(1),
        peso: z.number().int().min(0).max(1_000_000).nullable(),
      }),
    )
    .min(1)
    .max(20),
});

function mensagemDe(erro: unknown) {
  return erro instanceof Error ? erro.message : "Não deu para concluir.";
}

function revalidar() {
  revalidatePath("/estoque");
  revalidatePath("/estoque/producao");
  revalidatePath("/estoque/movimentos");
  revalidatePath("/estoque/perdas");
}

/** Registra uma produção. Repetida com a mesma chave, devolve a que existe. */
export async function registrarProducaoAcao(
  dados: unknown,
): Promise<
  RespostaDaProducao<{ id: string; repetida: boolean; alemDoSaldo: string[] }>
> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = esquemaDaProducao.safeParse(dados);
  if (!analise.success) {
    return {
      ok: false,
      erro: "Confira o que entrou e o que saiu: há um campo vazio ou inválido.",
    };
  }

  try {
    const feita = await registrarProducao(contexto, {
      ...analise.data,
      ocorridaEm: null,
    });
    revalidar();
    return {
      ok: true,
      dados: {
        id: feita.id,
        repetida: feita.repetida,
        alemDoSaldo: feita.alemDoSaldo,
      },
    };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

export async function estornarProducaoAcao(
  producaoId: string,
  motivo: string,
): Promise<RespostaDaProducao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = z
    .object({ producaoId: id, motivo: z.string().trim().min(3).max(400) })
    .safeParse({ producaoId, motivo });
  if (!analise.success) {
    return { ok: false, erro: "Diga por que a produção está sendo estornada." };
  }

  try {
    await estornarProducao(
      contexto,
      analise.data.producaoId,
      analise.data.motivo,
    );
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}
