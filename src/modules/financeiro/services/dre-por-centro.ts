/**
 * Consulta de DRE por centro de custo.
 *
 * Carrega os lançamentos do período (com a regra de rateio e suas
 * linhas, quando houver) e devolve o DRE já ajustado pelo rateio —
 * opcionalmente filtrado por centro. A matemática e a decisão de o que
 * cai onde estão em [schemas/dre-por-centro.ts].
 *
 * Trabalha com lançamentos QUITADOS, pela data da baixa. É a mesma
 * base que o DRE existente usa quando pergunta "qual foi o resultado
 * do período": competência é útil para contabilidade, mas quem fecha
 * o mês da pizzaria olha pelo que de fato saiu e entrou do caixa. A
 * tela de resultado pode trocar essa base no filtro.
 */

import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";

import {
  montarDrePorCentro,
  totaisPorCentro,
  type LancamentoComRateio,
} from "../schemas/dre-por-centro";
import { filtroIntegrado } from "../schemas/financeiro-integrado";

type Cliente = Prisma.TransactionClient;

async function escopo(ctx: ContextoSessao, tx: Cliente = db) {
  if (!pode(ctx, "financeiro.resultado"))
    throw new SemPermissao("ver o resultado do financeiro");
  if (!ctx.unidadeAtiva) throw new ExigeUnidade();
  if (!ctx.unidadesVisiveis.some((u) => u.id === ctx.unidadeAtiva!.id))
    throw new SemPermissao("acessar esta unidade");
  const unidade = await tx.unidade.findFirst({
    where: { id: ctx.unidadeAtiva.id, organizacaoId: ctx.organizacao.id },
  });
  if (!unidade) throw new SemPermissao("acessar esta unidade");
  return unidade;
}

/**
 * Lançamentos quitados do período, com tudo que o DRE por centro precisa:
 * valor líquido pago, categoria com `grupoDre`, centro único (quando houver),
 * e a regra com suas linhas (quando houver).
 *
 * Cancelados ficam de fora: eles nunca entraram no caixa. Lançamentos sem
 * `quitadoEm` também — é a conta ainda não paga.
 */
async function carregar(
  tx: Cliente,
  unidadeId: string,
  organizacaoId: string,
  filtro: { de?: Date; ate?: Date },
): Promise<LancamentoComRateio[]> {
  const brutos = await tx.lancamento.findMany({
    where: {
      unidadeId,
      status: "QUITADO",
      ...(filtro.de || filtro.ate
        ? {
            quitadoEm: {
              ...(filtro.de ? { gte: filtro.de } : {}),
              ...(filtro.ate ? { lt: filtro.ate } : {}),
            },
          }
        : {}),
    },
    select: {
      valorQuitado: true,
      valor: true,
      centroCustoId: true,
      categoria: { select: { nome: true, grupoDre: true } },
      regraRateio: {
        select: {
          linhas: {
            select: {
              centroCustoId: true,
              pontosBase: true,
              ordem: true,
            },
          },
        },
      },
    },
  });

  // `valor` do banco é Prisma.Decimal (ou string serializada). Usamos
  // `valorQuitado` quando preenchido — a realidade pode ter divergido do
  // boleto por desconto/juro.
  return brutos.map((l) => {
    const bruto = l.valorQuitado ?? l.valor;
    const valor = typeof bruto === "object" ? Number(bruto.toString()) : Number(bruto);
    return {
      valor,
      categoria: l.categoria,
      centroCustoId: l.centroCustoId,
      regraRateio: l.regraRateio
        ? { linhas: l.regraRateio.linhas }
        : null,
    };
  });
}

/**
 * O DRE do período, respeitando o rateio. Quando o filtro traz
 * `centroCustoId`, o DRE é só da fatia desse centro — o consolidado
 * (sem filtro) continua idêntico ao DRE que o módulo já calculava.
 *
 * `cmv` entra por fora porque é propriedade do Estoque, não do
 * Financeiro — a tela já o calcula de lá e passa aqui.
 */
export async function consultarDrePorCentro(
  ctx: ContextoSessao,
  entrada: unknown,
  cmv: number,
) {
  const filtro = filtroIntegrado.parse(entrada);
  const unidade = await escopo(ctx);
  const de = filtro.de ? new Date(filtro.de + "T00:00:00Z") : undefined;
  const ate = filtro.ate
    ? new Date(new Date(filtro.ate + "T00:00:00Z").getTime() + 86400000)
    : undefined;
  const lancamentos = await carregar(db, unidade.id, ctx.organizacao.id, {
    de,
    ate,
  });

  const dre = montarDrePorCentro(lancamentos, cmv, {
    centroCustoId: filtro.centroCustoId || null,
  });
  // `porCentro` é independente do filtro — serve para a tela mostrar
  // uma linha de total por centro ao lado do DRE consolidado.
  const porCentro = totaisPorCentro(lancamentos);

  return { dre, porCentro };
}
