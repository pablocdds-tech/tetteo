"use server";
import { revalidatePath } from "next/cache";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { SaiposClient, SaiposError } from "@/connectors/saipos/client";
import {
  reprocessarPeriodo,
  solicitarHistorico,
} from "@/connectors/saipos/sincronizar-relatorios";
import { diaDeslocado, horarioBrasilia } from "@/connectors/saipos/tempo";
import { db } from "@/server/db";

export type Resposta = { ok: boolean; mensagem: string } | null;

async function diretorDaUnidade() {
  const contexto = await obterContexto(),
    unidade = contexto?.unidadeAtiva;
  if (
    !contexto?.ehDiretor ||
    !pode(contexto, "analytics.ver") ||
    !unidade ||
    !contexto.unidadesVisiveis.some((u) => u.id === unidade.id)
  )
    return null;
  return {
    usuarioId: contexto.usuario.id,
    escopo: { organizacaoId: contexto.organizacao.id, unidadeId: unidade.id },
  };
}
const semPermissao = {
  ok: false,
  mensagem: "Só o diretor, com a unidade selecionada, pode fazer isto.",
};
const falha = (erro: unknown) => ({
  ok: false,
  mensagem:
    erro instanceof SaiposError
      ? erro.message
      : "Não foi possível concluir. Tente novamente em alguns minutos.",
});

export async function testarConexao(): Promise<Resposta> {
  const autorizado = await diretorDaUnidade();
  if (!autorizado) return semPermissao;
  try {
    const vinculo = await db.saiposVinculo.findFirst({
      where: { ...autorizado.escopo, habilitado: true, excluidoEm: null },
      select: { lojaSaiposId: true },
    });
    if (!vinculo)
      return {
        ok: false,
        mensagem: "Esta unidade ainda não está vinculada a uma loja Saipos.",
      };
    const ontem = diaDeslocado(horarioBrasilia().slice(0, 10), -1);
    const { total, daLoja } = await new SaiposClient().checkAccess(
      ontem,
      vinculo.lojaSaiposId,
    );
    if (daLoja)
      return {
        ok: true,
        mensagem: `Conexão confirmada: a Saipos devolveu vendas da loja ${vinculo.lojaSaiposId} no turno de ontem.`,
      };
    return {
      ok: false,
      mensagem: total
        ? `O token foi aceito, mas não devolveu vendas da loja ${vinculo.lojaSaiposId}. Peça à Saipos para confirmar quais lojas ele acessa.`
        : "O token foi aceito, mas não há vendas no turno de ontem. Se a loja abriu, peça à Saipos para confirmar o acesso.",
    };
  } catch (erro) {
    return falha(erro);
  }
}

export async function importarHistorico(
  _anterior: Resposta,
  formData: FormData,
): Promise<Resposta> {
  const autorizado = await diretorDaUnidade();
  if (!autorizado) return semPermissao;
  try {
    const criados = await solicitarHistorico(
      autorizado.escopo,
      String(formData.get("de") ?? ""),
      autorizado.usuarioId,
    );
    revalidatePath("/analytics/sincronizacao");
    return {
      ok: true,
      mensagem: criados
        ? `${criados} períodos entraram na fila. A importação começa em até um minuto, do mais recente para o mais antigo.`
        : "Todos os períodos desde essa data já estão na lista abaixo.",
    };
  } catch (erro) {
    return falha(erro);
  }
}

export async function reprocessar(
  _anterior: Resposta,
  formData: FormData,
): Promise<Resposta> {
  const autorizado = await diretorDaUnidade();
  if (!autorizado) return semPermissao;
  try {
    const aceito = await reprocessarPeriodo(
      autorizado.escopo,
      String(formData.get("id") ?? ""),
      autorizado.usuarioId,
    );
    revalidatePath("/analytics/sincronizacao");
    return aceito
      ? { ok: true, mensagem: "Período de volta na fila." }
      : { ok: false, mensagem: "Este período já está na fila." };
  } catch (erro) {
    return falha(erro);
  }
}
