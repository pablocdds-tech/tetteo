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
 * o mês da pizzaria olha pelo que de fato saiu e entrou do caixa.
 *
 * ---------------------------------------------------------------------------
 * AS MESMAS EXCLUSÕES DO DRE EXISTENTE.
 *
 * Três filtros pré-existem no módulo e precisam viver aqui também, ou o
 * novo caminho mudaria o consolidado em relação à versão anterior:
 *
 *  1. `restritoMaster`. Lançamentos marcados como visíveis só ao diretor
 *     ficam fora do que um não-diretor lê, mesmo tendo
 *     `financeiro.resultado`. É a decisão de [services/integrado.ts] e
 *     de [services/lancamentos.ts]: a permissão de VER resultado não
 *     é a mesma coisa que acesso irrestrito ao livro.
 *
 *  2. `composeDre: false`. O próprio lançamento está marcado como "não
 *     compor DRE" — tipicamente lançamentos técnicos.
 *
 *  3. `categoria.entraDre: false`. Categoria que o dono marcou como fora
 *     do resultado (ex.: movimentação patrimonial), mesmo tendo um
 *     `grupoDre` preenchido.
 *
 * As três exclusões rodam no banco (where), antes da expansão pelas
 * fatias do rateio — a função pura nem vê esses lançamentos.
 * ---------------------------------------------------------------------------
 */

import { Prisma } from "@prisma/client";

import { type ContextoSessao } from "@/core/sessao/nucleo";

import {
  montarDrePorCentro,
  totaisPorCentro,
  type LancamentoComRateio,
} from "../schemas/dre-por-centro";
import { filtroIntegrado } from "../schemas/financeiro-integrado";
import { transacaoFinanceira } from "./integrado";

type Cliente = Prisma.TransactionClient;

/**
 * Lançamentos quitados do período, já com as três exclusões do DRE
 * aplicadas (visibilidade, composeDre, entraDre).
 *
 * `select` traz a categoria, o centro único (quando houver) e a regra
 * com suas linhas (quando houver). A carga é modesta: o DRE mostra o
 * período inteiro, mas são lançamentos quitados filtrados por data.
 */
async function carregar(
  tx: Cliente,
  ctx: ContextoSessao,
  unidadeId: string,
  filtro: { de?: Date; ate?: Date },
): Promise<LancamentoComRateio[]> {
  const brutos = await tx.lancamento.findMany({
    where: {
      unidadeId,
      status: "QUITADO",
      composeDre: true,
      ...(ctx.ehDiretor ? {} : { restritoMaster: false }),
      OR: [{ categoria: null }, { categoria: { entraDre: true } }],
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
    const valor =
      typeof bruto === "object" ? Number(bruto.toString()) : Number(bruto);
    return {
      valor,
      categoria: l.categoria,
      centroCustoId: l.centroCustoId,
      regraRateio: l.regraRateio ? { linhas: l.regraRateio.linhas } : null,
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
 *
 * Roda dentro de `transacaoFinanceira`: além de validar permissão e
 * unidade, abre o escopo RLS exigido por `centro_custo_financeiro` e
 * suas relações.
 */
export async function consultarDrePorCentro(
  ctx: ContextoSessao,
  entrada: unknown,
  cmv: number,
) {
  const filtro = filtroIntegrado.parse(entrada);
  const de = filtro.de ? new Date(filtro.de + "T00:00:00Z") : undefined;
  const ate = filtro.ate
    ? new Date(new Date(filtro.ate + "T00:00:00Z").getTime() + 86400000)
    : undefined;

  return transacaoFinanceira(
    ctx,
    "financeiro.resultado",
    async (tx, unidadeId) => {
      const lancamentos = await carregar(tx, ctx, unidadeId, { de, ate });

      const dre = montarDrePorCentro(lancamentos, cmv, {
        centroCustoId: filtro.centroCustoId || null,
      });
      // `porCentro` é independente do filtro — serve para a tela mostrar
      // uma linha de total por centro ao lado do DRE consolidado.
      const porCentro = totaisPorCentro(lancamentos);

      return { dre, porCentro };
    },
  );
}

// Prisma é usado como valor em `Prisma.TransactionClient`.
void Prisma;
