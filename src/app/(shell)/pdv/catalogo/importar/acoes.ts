"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";

import { obterContexto } from "@/core/sessao/contexto";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import type {
  ResultadoConferencia,
  ResultadoImportacao,
} from "@/modules/pdv/importacao-types";
import { ErroPdv } from "@/modules/pdv/schemas/erro";

import { lerArquivoDeCardapio } from "./arquivo";
import { conferirCardapio, importarCardapio } from "./importar";

const esquemaEscolhidos = z
  .array(
    z.object({
      origem: z.string().min(1).max(100),
      assinatura: z.string().length(64),
    }),
  )
  .min(1)
  .max(2000);

/** Só recusa conhecida vira mensagem; o resto sobe e a tela não afirma nada. */
function explicar(erro: unknown): string {
  if (
    erro instanceof ErroPdv ||
    erro instanceof SemPermissao ||
    erro instanceof ExigeUnidade
  )
    return erro.message;
  if (
    erro instanceof ZodError ||
    (erro instanceof Prisma.PrismaClientKnownRequestError &&
      erro.code === "P2002")
  )
    return "O cardápio ou o cadastro mudou depois da conferência. Escolha o arquivo de novo.";
  throw erro;
}
const SESSAO = "Sua sessão expirou. Entre novamente para continuar.";

export async function conferirCardapioAcao(
  texto: unknown,
): Promise<ResultadoConferencia> {
  const ctx = await obterContexto();
  if (!ctx) return { erro: SESSAO };
  try {
    return {
      conferencia: await conferirCardapio(ctx, lerArquivoDeCardapio(texto)),
    };
  } catch (erro) {
    return { erro: explicar(erro) };
  }
}

export async function importarCardapioAcao(
  texto: unknown,
  escolhidos: unknown,
): Promise<ResultadoImportacao> {
  const ctx = await obterContexto();
  if (!ctx) return { erro: SESSAO };
  let resultado: Awaited<ReturnType<typeof importarCardapio>>;
  try {
    resultado = await importarCardapio(
      ctx,
      lerArquivoDeCardapio(texto),
      esquemaEscolhidos.parse(escolhidos),
    );
  } catch (erro) {
    return { erro: explicar(erro) };
  }
  // Fora do try: falha ao atualizar a tela não desfaz o que já foi gravado.
  revalidatePath("/pdv", "layout");
  revalidatePath("/cardapio", "layout");
  const { criados, atualizados } = resultado;
  const contar = (n: number, acao: string) =>
    n && `${n} ${n === 1 ? `produto ${acao}` : `produtos ${acao}s`}`;
  const partes = [
    contar(criados, "criado"),
    contar(atualizados, "atualizado"),
  ].filter(Boolean);
  return { ok: `${partes.join(" e ") || "Nada precisou mudar"}.` };
}
