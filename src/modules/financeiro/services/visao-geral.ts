import { z } from "zod";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";

import { diaNoFuso } from "../schemas/bancos";
import { montarVisaoGeral } from "../schemas/visao-geral";
import { transacaoFinanceira } from "./integrado";
import {
  fusoDaUnidade,
  saldosDasContas,
  titulosAbertos,
} from "./titulos-abertos";

/**
 * A VISÃO GERAL — a página inicial do Financeiro.
 *
 * Responde, nesta ordem: quanto tenho, o que já venceu, o que vence hoje, o
 * que vem em 7 e em 30 dias, o que tenho a receber, em que dia o caixa fica
 * negativo e o que está mal cadastrado. Só lê; a conta é de
 * `schemas/visao-geral.ts`.
 *
 * PERÍMETRO: consolidado (a unidade inteira) ou uma empresa (CNPJ). No recorte
 * por empresa, lançamentos e contas SEM empresa ficam de fora — e a tela diz
 * quantos são, em vez de escondê-los.
 *
 * SALDO: só o diretor vê, a mesma regra da tela de contas (o saldo
 * consolidado revelaria os lançamentos restritos por diferença). Para os
 * demais a projeção mostra o movimento previsto, sem saldo.
 */
const filtro = z.object({
  empresaId: z.string().trim().max(128).default(""),
});

export async function consultarVisaoGeral(
  ctx: ContextoSessao,
  entrada: unknown = {},
) {
  const { empresaId: pedido } = filtro.parse(entrada);
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) => {
    const base = { organizacaoId: ctx.organizacao.id, unidadeId };
    const visivel = ctx.ehDiretor ? {} : { restritoMaster: false };
    const fuso = await fusoDaUnidade(tx, unidadeId);
    const hoje = diaNoFuso(new Date(), fuso);
    const empresas = await tx.empresaFinanceira.findMany({
      where: { ...base, ativa: true },
      orderBy: { nome: "asc" },
      select: { id: true, nome: true, cnpj: true },
    });
    // Um identificador desconhecido cai no consolidado, sem erro: o endereço
    // pode ter sido guardado antes de a empresa ser desativada.
    const empresa = empresas.find((e) => e.id === pedido) ?? null;
    const daEmpresa = empresa ? { empresaId: empresa.id } : {};

    const [
      titulos,
      contasAtivas,
      saldos,
      semCategoria,
      semEmpresa,
      pendenciasInter,
      notasSemConta,
    ] = await Promise.all([
      titulosAbertos(tx, {
        unidadeId,
        verRestritos: ctx.ehDiretor,
        fuso,
        empresaId: empresa?.id,
      }),
      tx.contaFinanceira.count({
        where: { unidadeId, ativa: true, ...daEmpresa },
      }),
      ctx.ehDiretor
        ? saldosDasContas(tx, { ...base, fuso })
        : Promise.resolve(null),
      tx.lancamento.count({
        where: {
          unidadeId,
          ...visivel,
          ...daEmpresa,
          status: { not: "CANCELADO" },
          categoriaId: null,
        },
      }),
      tx.lancamento.count({
        where: {
          unidadeId,
          ...visivel,
          status: { not: "CANCELADO" },
          empresaId: null,
        },
      }),
      tx.pendenciaInter.count({
        where: {
          ...base,
          status: "pendente",
          integracao: { ambiente: "producao", ...daEmpresa },
        },
      }),
      tx.notaEntrada.count({
        where: {
          unidadeId,
          status: "LANCADA",
          contaAPagar: null,
          valorTotal: { gt: 0 },
        },
      }),
    ]);

    const contas = saldos
      ? saldos.filter((c) => !empresa || c.empresaId === empresa.id)
      : null;
    // Conta de compensação é um acerto entre CNPJs, não dinheiro em mãos.
    const disponiveis = contas?.filter((c) => !c.compensacao) ?? null;
    const saldoCentavos =
      disponiveis && disponiveis.length
        ? disponiveis.reduce((s, c) => s + c.centavos, 0)
        : null;
    const visao = montarVisaoGeral({ hoje, saldoCentavos, titulos });

    return {
      unidade: ctx.unidadeAtiva!.nome,
      hoje,
      fuso,
      empresas,
      empresaId: empresa?.id ?? "",
      saldo: {
        centavos: saldoCentavos,
        /** Por que o saldo não aparece, quando não aparece. */
        falta: !ctx.ehDiretor
          ? ("restrito" as const)
          : contasAtivas === 0
            ? ("sem-conta" as const)
            : saldoCentavos === null
              ? ("so-compensacao" as const)
              : null,
        contas:
          contas?.map((c) => ({
            ...c,
            empresa: empresas.find((e) => e.id === c.empresaId)?.nome ?? null,
          })) ?? null,
      },
      primeiroUso: contasAtivas === 0 && titulos.length === 0,
      visao,
      pendencias: {
        semCategoria,
        semEmpresa,
        inter: pendenciasInter,
        vencidas:
          visao.pagar.vencido.quantidade + visao.receber.vencido.quantidade,
        notasSemConta,
      },
      permissoes: {
        editar: pode(ctx, "financeiro.lancar"),
        resultado: pode(ctx, "financeiro.resultado"),
        diretor: ctx.ehDiretor,
      },
    };
  });
}

export type DadosDaVisaoGeral = Awaited<ReturnType<typeof consultarVisaoGeral>>;
