import { revalidatePath } from "next/cache";
import { obterContexto } from "@/core/sessao/contexto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { ArquivoRecusado } from "@/server/arquivos";
import { ErroLinks } from "./escopo";

export type RespostaLinks<T = void> = { valor: T } | { erros: string[] };

/** Só recusa conhecida vira mensagem; o resto sobe e a tela não afirma nada. */
export async function executarAcao<T>(
  operacao: (ctx: ContextoSessao) => Promise<T>,
): Promise<RespostaLinks<T>> {
  const ctx = await obterContexto();
  if (!ctx)
    return { erros: ["Sua sessão expirou. Entre novamente para continuar."] };
  let valor: T;
  try {
    valor = await operacao(ctx);
  } catch (erro) {
    if (erro instanceof ErroLinks) return { erros: erro.motivos };
    if (
      erro instanceof ExigeUnidade ||
      erro instanceof SemPermissao ||
      erro instanceof ArquivoRecusado
    )
      return { erros: [erro.message] };
    throw erro;
  }
  revalidatePath("/pagina-de-links", "layout");
  return { valor };
}
