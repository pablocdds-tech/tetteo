import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { obterContexto } from "@/core/sessao/contexto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { ArquivoRecusado } from "@/server/arquivos";
import type { RespostaOnline } from "../online/resposta";
import { ErroPdv } from "../schemas/erro";

/** Só recusa conhecida vira mensagem; o resto sobe e a tela não afirma nada. */
export async function executarAcaoOnline<T>(
  operacao: (ctx: ContextoSessao) => Promise<T>,
): Promise<RespostaOnline<T>> {
  const ctx = await obterContexto();
  if (!ctx)
    return { erro: "Sua sessão expirou. Entre novamente para continuar." };
  let valor: T;
  try {
    valor = await operacao(ctx);
  } catch (erro) {
    if (
      erro instanceof ErroPdv ||
      erro instanceof ExigeUnidade ||
      erro instanceof SemPermissao ||
      erro instanceof ArquivoRecusado
    )
      return { erro: erro.message };
    if (erro instanceof ZodError)
      return {
        erro:
          erro.issues.find((i) => i.code === "custom")?.message ??
          "Confira os campos preenchidos e tente de novo.",
      };
    throw erro;
  }
  // Fora do try: falha ao atualizar a tela não desfaz o que já foi gravado.
  revalidatePath("/pdv", "layout");
  return { valor };
}
