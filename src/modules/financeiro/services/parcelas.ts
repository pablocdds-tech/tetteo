import { createHash } from "node:crypto";

import { z } from "zod";

import type { ContextoSessao } from "@/core/sessao/nucleo";

import { centavos, dataBancaria, reais } from "../schemas/bancos";
import { valorLiquido } from "../schemas/conciliacao-inter";
import { lancamentoParcelado } from "../schemas/financeiro-integrado";
import {
  planejarParcelas,
  resumirGrupo,
  type ParcelaDoGrupo,
} from "../schemas/parcelas";
import { diaDoVencimento } from "../schemas/visao-geral";
import {
  auditar,
  exigirDiretor,
  transacaoFinanceira,
  validarReferenciasDoLancamento,
} from "./integrado";
import { fusoDaUnidade } from "./titulos-abertos";

/**
 * LANÇAMENTO PARCELADO — uma compra, N contas, uma transação.
 *
 * Cria N lançamentos ligados por `grupoParcelas`, cada um com `parcela` e
 * `totalParcelas`. O valor é dividido em centavos (soma exata) e os
 * vencimentos são mensais; a COMPETÊNCIA de todas é a da compra — a despesa é
 * uma só, o caixa é que sai em N datas.
 *
 * IDEMPOTÊNCIA: a chave do formulário vira a chave de criação de cada parcela
 * (`<chave>#<n>`), com a mesma assinatura dos dados. Repetir a requisição
 * devolve o grupo já criado; reusar a chave com outros dados é recusado. Nada
 * muda em `salvarLancamentoIntegrado`: quem não parcela continua lá.
 *
 * NOTA DE ENTRADA: quando a conta nasce de uma nota do Estoque, a PRIMEIRA
 * parcela carrega `notaEntradaId` (único no banco — a segunda conta para a
 * mesma nota é impossível) e as demais se ligam a ela pelo `grupoParcelas`.
 * A nota inteira é o grupo; o vínculo único é a trava.
 */
export async function salvarLancamentoParcelado(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const dados = lancamentoParcelado.parse(entrada);
  const { chave, ...corpo } = dados;
  const assinatura = createHash("sha256")
    .update(JSON.stringify(corpo))
    .digest("hex");
  const parcelas = planejarParcelas(
    Number(centavos(dados.valor)),
    dados.vezes,
    dados.vencimento,
  );
  return transacaoFinanceira(
    ctx,
    "financeiro.lancar",
    async (tx, unidadeId) => {
      if (dados.restritoMaster) exigirDiretor(ctx);
      const anteriores = await tx.lancamento.findMany({
        where: {
          unidadeId,
          OR: [
            { chaveCriacao: chave },
            { chaveCriacao: { startsWith: `${chave}#` } },
          ],
        },
        orderBy: [{ parcela: "asc" }, { id: "asc" }],
        select: {
          id: true,
          assinaturaCriacao: true,
          grupoParcelas: true,
        },
      });
      if (anteriores.length) {
        if (anteriores.some((a) => a.assinaturaCriacao !== assinatura))
          throw new Error("Esta chave já foi usada com outros dados.");
        return {
          ids: anteriores.map((a) => a.id),
          grupo: anteriores[0].grupoParcelas,
          repetida: true,
        };
      }
      await validarReferenciasDoLancamento(tx, ctx, unidadeId, dados);
      let fornecedorId: string | undefined;
      if (dados.notaEntradaId) {
        if (dados.direcao !== "PAGAR")
          throw new Error("Nota de entrada só gera conta a pagar.");
        const nota = await tx.notaEntrada.findFirst({
          where: { id: dados.notaEntradaId, unidadeId, status: "LANCADA" },
          select: { id: true, fornecedorId: true },
        });
        if (!nota)
          throw new Error(
            "Nota não encontrada nesta unidade ou ainda não lançada no Estoque.",
          );
        if (await tx.lancamento.count({ where: { notaEntradaId: nota.id } }))
          throw new Error("Esta nota já tem conta a pagar.");
        fornecedorId = nota.fornecedorId;
      }
      const grupo = dados.vezes > 1 ? `parcelas:${chave}` : null;
      const ids: string[] = [];
      for (const p of parcelas) {
        const salvo = await tx.lancamento.create({
          data: {
            unidadeId,
            empresaId: dados.empresaId,
            pessoaId: dados.pessoaId,
            categoriaId: dados.categoriaId,
            centroCustoId: dados.centroCustoId,
            regraRateioId: dados.regraRateioId,
            fornecedorId,
            direcao: dados.direcao,
            descricao: dados.descricao,
            valor: reais(BigInt(p.centavos)),
            vencimento: dataBancaria(p.vencimento),
            competencia: dataBancaria(dados.competencia),
            tipoPagamento: dados.tipoPagamento,
            historico: dados.historico,
            numeroPedido: dados.numeroPedido,
            numeroNotaFiscal: dados.numeroNotaFiscal,
            observacao: dados.observacao,
            composeDre: dados.composeDre,
            restritoMaster: dados.restritoMaster,
            notaEntradaId: p.numero === 1 ? dados.notaEntradaId : null,
            grupoParcelas: grupo,
            parcela: grupo ? p.numero : null,
            totalParcelas: grupo ? dados.vezes : null,
            criadoPorId: ctx.usuario.id,
            chaveCriacao: `${chave}#${p.numero}`,
            assinaturaCriacao: assinatura,
          },
        });
        await auditar(tx, ctx, "Lancamento", salvo.id, null, salvo);
        ids.push(salvo.id);
      }
      return { ids, grupo, repetida: false };
    },
  );
}

/**
 * O grupo de parcelas a que um lançamento pertence: cada parcela com o que
 * falta, e o resumo (total, pago, em aberto, próxima). `null` quando o
 * lançamento não é parcelado.
 */
export async function grupoDeParcelas(ctx: ContextoSessao, id: string) {
  return transacaoFinanceira(ctx, "financeiro.ver", async (tx, unidadeId) => {
    const visivel = ctx.ehDiretor ? {} : { restritoMaster: false };
    const l = await tx.lancamento.findFirst({
      where: { id, unidadeId, ...visivel },
      select: { grupoParcelas: true },
    });
    if (!l) throw new Error("Lançamento não encontrado.");
    if (!l.grupoParcelas) return null;
    const fuso = await fusoDaUnidade(tx, unidadeId);
    const linhas = await tx.lancamento.findMany({
      where: { unidadeId, grupoParcelas: l.grupoParcelas, ...visivel },
      orderBy: [{ parcela: "asc" }, { vencimento: "asc" }],
      include: { baixas: { where: { estornadoEm: null } } },
    });
    const parcelas: (ParcelaDoGrupo & { totalParcelas: number | null })[] =
      linhas.map((p) => ({
        id: p.id,
        parcela: p.parcela,
        totalParcelas: p.totalParcelas,
        status: p.status,
        dia: diaDoVencimento(p.vencimento, fuso),
        liquidoCentavos: Number(valorLiquido(p)),
        pagoCentavos: Number(
          p.baixas.length
            ? p.baixas.reduce((s, b) => s + centavos(b.valor), 0n)
            : centavos(p.valorQuitado ?? 0),
        ),
      }));
    return {
      grupo: l.grupoParcelas,
      notaEntradaId: linhas.find((p) => p.notaEntradaId)?.notaEntradaId ?? null,
      parcelas,
      resumo: resumirGrupo(parcelas),
    };
  });
}

export type GrupoDeParcelas = NonNullable<
  Awaited<ReturnType<typeof grupoDeParcelas>>
>;

/**
 * Cancela de uma vez as parcelas EM ABERTO do grupo a que o lançamento
 * pertence. Ficam como estão as quitadas e as que já receberam alguma baixa
 * (o dinheiro saiu por elas; para desfazer, estorna-se a baixa antes).
 *
 * Exige a confirmação expressa (`confirmar: true`): é uma ação que apaga
 * várias obrigações com um toque. Repetir não muda nada — na segunda vez não
 * há mais parcela livre para cancelar.
 */
export async function cancelarGrupoDeParcelas(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const { id } = z
    .object({
      id: z.string().min(1).max(128),
      confirmar: z.literal(true, {
        error: "Confirme o cancelamento das parcelas em aberto.",
      }),
    })
    .parse(entrada);
  return transacaoFinanceira(
    ctx,
    "financeiro.lancar",
    async (tx, unidadeId) => {
      const visivel = ctx.ehDiretor ? {} : { restritoMaster: false };
      const l = await tx.lancamento.findFirst({
        where: { id, unidadeId, ...visivel },
        select: { grupoParcelas: true },
      });
      if (!l) throw new Error("Lançamento não encontrado.");
      if (!l.grupoParcelas)
        throw new Error("Este lançamento não faz parte de um parcelamento.");
      const parcelas = await tx.lancamento.findMany({
        where: { unidadeId, grupoParcelas: l.grupoParcelas, ...visivel },
        orderBy: [{ parcela: "asc" }, { vencimento: "asc" }],
        include: { baixas: { where: { estornadoEm: null } } },
      });
      const livres = parcelas.filter(
        (p) => p.status === "ABERTO" && !p.baixas.length && !p.valorQuitado,
      );
      const agora = new Date();
      for (const p of livres) {
        await tx.lancamento.update({
          where: { id: p.id },
          data: {
            status: "CANCELADO",
            canceladoEm: agora,
            versao: { increment: 1 },
          },
        });
        await auditar(tx, ctx, "Lancamento", p.id, p, {
          status: "CANCELADO",
          motivo: "cancelamento do grupo de parcelas",
        });
      }
      const jaCanceladas = parcelas.filter(
        (p) => p.status === "CANCELADO",
      ).length;
      return {
        grupo: l.grupoParcelas,
        canceladas: livres.length,
        /** Quitadas ou com baixa: ficaram como estavam. */
        preservadas: parcelas.length - livres.length - jaCanceladas,
        centavosCancelados: livres.reduce(
          (s, p) => s + Number(valorLiquido(p)),
          0,
        ),
      };
    },
  );
}
