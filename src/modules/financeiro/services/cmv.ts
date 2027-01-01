import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import {
  cmvDoPeriodo,
  configuracaoDoCmv,
  diaDeOperacao,
  painelDoCmv,
  periodoEntre,
  type PainelDeCmv,
  type PeriodoDoPainel,
} from "@/server/cmv";

/**
 * O CMV VISTO DO FINANCEIRO.
 *
 * O Financeiro NÃO calcula CMV. Ele pergunta a `server/cmv` — a mesma fonte
 * que o Estoque lê — e confere a permissão dele (`financeiro.resultado`). É
 * por isso que o percentual da visão geral, o da DRE e o do painel do Estoque
 * não podem discordar: são o mesmo objeto, lido pela mesma função.
 *
 * E é por isso também que a compra de mercadoria não aparece aqui como custo.
 * O que foi PAGO em julho e CONSUMIDO em agosto é custo de agosto; somar as
 * compras ao resultado contaria o queijo duas vezes.
 */

function escopoDoResultado(ctx: ContextoSessao) {
  if (!pode(ctx, "financeiro.ver") || !pode(ctx, "financeiro.resultado")) {
    throw new SemPermissao("ver o resultado e o CMV");
  }
  if (!ctx.unidadeAtiva) throw new ExigeUnidade();
  return { organizacaoId: ctx.organizacao.id, unidadeId: ctx.unidadeAtiva.id };
}

/** O painel inteiro: semana, mês, ano e as doze semanas. */
export async function cmvParaOFinanceiro(
  ctx: ContextoSessao,
  agora: Date = new Date(),
): Promise<PainelDeCmv> {
  return painelDoCmv(escopoDoResultado(ctx), agora);
}

/** O CMV de um intervalo — o mesmo período de competência da DRE. */
export async function cmvDaCompetencia(
  ctx: ContextoSessao,
  de: string,
  ate: string,
): Promise<PeriodoDoPainel> {
  const r = await cmvDoPeriodo(escopoDoResultado(ctx), {
    tipo: "PERSONALIZADO",
    de,
    ate,
  });
  return r.atual;
}

/** O que a linha de CMV da DRE recebe. */
export type CmvDaDre = {
  centavos: number | null;
  tipo: "REAL" | "ESTIMADO" | "INDISPONIVEL";
  rotulo: string;
};

export function paraADre(periodo: PeriodoDoPainel): CmvDaDre {
  const tipo = periodo.apuracao.tipo;
  return {
    centavos: periodo.apuracao.cmv,
    tipo,
    rotulo:
      tipo === "REAL"
        ? "CMV real — inventário aprovado nas duas viradas"
        : tipo === "ESTIMADO"
          ? "CMV estimado — falta contagem de parte dos itens"
          : "CMV indisponível — faltam dados para apuração",
  };
}

/**
 * As regras do período do CMV (de onde vem a receita, a base e o calendário
 * do dia de operação), para a margem por canal somar as MESMAS vendas que o
 * CMV usa como denominador.
 */
export async function regrasDoCmvParaOFinanceiro(ctx: ContextoSessao) {
  const escopo = escopoDoResultado(ctx);
  return { escopo, configuracao: await configuracaoDoCmv(escopo.unidadeId) };
}

export { diaDeOperacao, periodoEntre };
