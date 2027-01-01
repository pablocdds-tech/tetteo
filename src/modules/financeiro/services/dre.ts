import { z } from "zod";

import type { ContextoSessao } from "@/core/sessao/nucleo";

import { dataBancaria, diaNoFuso } from "../schemas/bancos";
import { valorLiquido } from "../schemas/conciliacao-inter";
import { montarDre, type MovimentoDre } from "../schemas/dre";
import { mesDe, periodoAnterior } from "../schemas/dre-cascata";
import { diaIntegrado } from "../schemas/financeiro-integrado";
import { transacaoFinanceira } from "./integrado";
import { fusoDaUnidade } from "./titulos-abertos";

/**
 * O RESULTADO (DRE) POR COMPETÊNCIA.
 *
 * Lê os lançamentos do período pela data de competência e entrega a DRE do
 * período e a do período anterior, montadas por `montarDre` — com CMV ZERO de
 * propósito: o CMV é do Estoque e entra na tela por fora (`montarCascata`).
 *
 * O que compõe o resultado é o mesmo que o filtro `dre=1` da lista devolve:
 * não cancelado, lançamento e plano marcados para o resultado. Assim o link de
 * cada linha abre exatamente os lançamentos que a formam.
 *
 * COMPRAS DE MERCADORIA são somadas à parte, marcadas ou não para o resultado
 * (a conta que nasce de uma nota de entrada não compõe o resultado): são
 * informação, nunca custo — o custo é o CMV.
 */
const filtro = z.object({
  de: diaIntegrado.optional(),
  ate: diaIntegrado.optional(),
  empresaId: z.string().trim().max(128).default(""),
});

export async function consultarDre(ctx: ContextoSessao, entrada: unknown = {}) {
  const pedido = filtro.parse(entrada);
  return transacaoFinanceira(
    ctx,
    "financeiro.resultado",
    async (tx, unidadeId) => {
      const fuso = await fusoDaUnidade(tx, unidadeId);
      const hoje = diaNoFuso(new Date(), fuso);
      const mes = mesDe(hoje);
      // Padrão: o mês atual. Intervalo invertido volta ao padrão.
      const periodo =
        pedido.de && pedido.ate && pedido.de <= pedido.ate
          ? { de: pedido.de, ate: pedido.ate }
          : pedido.de && !pedido.ate
            ? { de: pedido.de, ate: mesDe(pedido.de).ate }
            : mes;
      const antes = periodoAnterior(periodo.de, periodo.ate);
      const empresas = await tx.empresaFinanceira.findMany({
        where: { organizacaoId: ctx.organizacao.id, unidadeId, ativa: true },
        orderBy: { nome: "asc" },
        select: { id: true, nome: true, cnpj: true },
      });
      const empresa = empresas.find((e) => e.id === pedido.empresaId) ?? null;
      const escopo = {
        unidadeId,
        ...(ctx.ehDiretor ? {} : { restritoMaster: false }),
        ...(empresa ? { empresaId: empresa.id } : {}),
        status: { not: "CANCELADO" as const },
      };
      const noPeriodo = (p: { de: string; ate: string }) => ({
        competencia: { gte: dataBancaria(p.de), lte: dataBancaria(p.ate) },
      });
      const carregar = async (p: { de: string; ate: string }) => {
        const linhas = await tx.lancamento.findMany({
          where: { ...escopo, ...noPeriodo(p) },
          select: {
            direcao: true,
            valor: true,
            desconto: true,
            multa: true,
            juros: true,
            composeDre: true,
            categoria: {
              select: { id: true, nome: true, grupoDre: true, entraDre: true },
            },
          },
        });
        const movimentos: MovimentoDre[] = [];
        const categorias: Record<string, string> = {};
        let compras = 0;
        for (const l of linhas) {
          const reais = Number(valorLiquido(l)) / 100;
          const grupo = l.categoria?.grupoDre ?? null;
          if (l.categoria) categorias[l.categoria.nome] = l.categoria.id;
          if (grupo === "MERCADORIA") {
            compras += Math.round(reais * 100);
            continue;
          }
          if (!l.composeDre || l.categoria?.entraDre === false) continue;
          // Receita soma na linha de receita; o resto soma como custo. Um
          // recebimento classificado num grupo de custo abate esse custo.
          const aFavor = (grupo === "RECEITA") === (l.direcao === "RECEBER");
          movimentos.push({
            valor: aFavor || grupo === null ? reais : -reais,
            categoria: l.categoria
              ? { nome: l.categoria.nome, grupoDre: grupo }
              : null,
          });
        }
        return {
          dre: { ...montarDre(movimentos, 0), comprasIgnoradas: compras / 100 },
          categorias,
          quantidade: linhas.length,
        };
      };
      const [atual, anterior, semCompetencia] = await Promise.all([
        carregar(periodo),
        carregar(antes),
        tx.lancamento.count({ where: { ...escopo, competencia: null } }),
      ]);
      return {
        unidade: ctx.unidadeAtiva!.nome,
        hoje,
        periodo,
        periodoAnterior: antes,
        mesAtual: mes,
        empresas,
        empresaId: empresa?.id ?? "",
        atual: atual.dre,
        anterior: anterior.dre,
        /** nome da categoria → id, para o link de cada categoria. */
        categorias: atual.categorias,
        quantidade: atual.quantidade,
        semCompetencia,
      };
    },
  );
}

export type DadosDaDre = Awaited<ReturnType<typeof consultarDre>>;
