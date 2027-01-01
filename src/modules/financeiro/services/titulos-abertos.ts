import type { Prisma } from "@prisma/client";

import { centavos, diaNoFuso } from "../schemas/bancos";
import { valorLiquido } from "../schemas/conciliacao-inter";
import { diaDoVencimento, type TituloAberto } from "../schemas/visao-geral";

type Tx = Prisma.TransactionClient;

/**
 * Leituras que a visão geral e a lista de lançamentos compartilham.
 *
 * Recebem a transação pronta (com o isolamento por linha já ligado por
 * `transacaoFinanceira`) e não abrem outra: quem chama decide a permissão.
 */

export async function fusoDaUnidade(tx: Tx, unidadeId: string) {
  return (
    await tx.unidade.findUniqueOrThrow({
      where: { id: unidadeId },
      select: { fusoHorario: true },
    })
  ).fusoHorario;
}

/** O que está em aberto, com o dia do vencimento e o que falta pagar. */
export async function titulosAbertos(
  tx: Tx,
  {
    unidadeId,
    verRestritos,
    fuso,
    empresaId,
  }: {
    unidadeId: string;
    verRestritos: boolean;
    fuso: string;
    empresaId?: string | null;
  },
): Promise<TituloAberto[]> {
  const linhas = await tx.lancamento.findMany({
    where: {
      unidadeId,
      status: "ABERTO",
      ...(verRestritos ? {} : { restritoMaster: false }),
      ...(empresaId ? { empresaId } : {}),
    },
    select: {
      direcao: true,
      vencimento: true,
      valor: true,
      desconto: true,
      multa: true,
      juros: true,
      valorQuitado: true,
      baixas: { where: { estornadoEm: null }, select: { valor: true } },
    },
  });
  return linhas
    .map((l) => {
      const pago = l.baixas.length
        ? l.baixas.reduce((s, b) => s + centavos(b.valor), 0n)
        : centavos(l.valorQuitado ?? 0);
      return {
        direcao: l.direcao,
        dia: diaDoVencimento(l.vencimento, fuso),
        centavos: Number(valorLiquido(l) - pago),
      };
    })
    .filter((t) => t.centavos > 0);
}

export type SaldoDaConta = {
  id: string;
  nome: string;
  tipo: "CAIXA" | "BANCO";
  empresaId: string | null;
  titularidade: string | null;
  compensacao: boolean;
  centavos: number;
};

/**
 * O saldo de cada conta ativa, HOJE — a mesma conta de `consultarFinanceiro`
 * (saldo inicial no corte + baixas − pagamentos ± transferências), repetida
 * aqui para a visão geral não carregar a tela inteira de lançamentos. Um teste
 * de integração prende as duas no mesmo número.
 *
 * Só para o diretor: o saldo consolidado revelaria, por diferença, os
 * lançamentos restritos.
 */
export async function saldosDasContas(
  tx: Tx,
  {
    organizacaoId,
    unidadeId,
    fuso,
  }: { organizacaoId: string; unidadeId: string; fuso: string },
): Promise<SaldoDaConta[]> {
  const base = { organizacaoId, unidadeId };
  const [contas, transferencias, antigasTransferencias, antigas] =
    await Promise.all([
      tx.contaFinanceira.findMany({
        where: { unidadeId, ativa: true },
        orderBy: { nome: "asc" },
      }),
      tx.transferenciaInterna.findMany({
        where: { ...base, estornadoEm: null },
      }),
      tx.transferenciaFinanceira.findMany({ where: { unidadeId } }),
      tx.lancamento.findMany({
        where: { unidadeId, status: "QUITADO", baixas: { none: {} } },
        select: {
          contaId: true,
          direcao: true,
          valorQuitado: true,
          quitadoEm: true,
        },
      }),
    ]);
  const baixas: { contaId: string; dataPagamento: Date; centavos: bigint }[] =
    [];
  for (const direcao of ["PAGAR", "RECEBER"] as const)
    for (const g of await tx.baixaFinanceira.groupBy({
      by: ["contaId", "dataPagamento"],
      where: { ...base, estornadoEm: null, lancamento: { direcao } },
      _sum: { valor: true },
    }))
      baixas.push({
        contaId: g.contaId,
        dataPagamento: g.dataPagamento,
        centavos:
          centavos(g._sum.valor ?? 0) * (direcao === "RECEBER" ? 1n : -1n),
      });
  const hoje = diaNoFuso(new Date(), fuso);
  const dia = (d: Date) => d.toISOString().slice(0, 10);
  return contas.map((c) => {
    const corte = diaNoFuso(c.iniciadaEm, fuso);
    const noSaldo = (d: Date) =>
      dia(d) <= hoje && (!c.corteAplicado || dia(d) >= corte);
    let saldo =
      !c.corteAplicado || corte <= hoje ? centavos(c.saldoInicial) : 0n;
    for (const b of baixas)
      if (b.contaId === c.id && noSaldo(b.dataPagamento)) saldo += b.centavos;
    for (const l of antigas)
      if (l.contaId === c.id && l.quitadoEm && noSaldo(l.quitadoEm))
        saldo +=
          centavos(l.valorQuitado ?? 0) * (l.direcao === "RECEBER" ? 1n : -1n);
    for (const t of transferencias)
      if (noSaldo(t.data)) {
        if (t.origemId === c.id) saldo -= centavos(t.valor);
        if (t.destinoId === c.id) saldo += centavos(t.valor);
      }
    for (const t of antigasTransferencias)
      if (noSaldo(t.data)) {
        if (t.origemId === c.id) saldo -= t.valorCentavos;
        if (t.destinoId === c.id) saldo += t.valorCentavos;
      }
    return {
      id: c.id,
      nome: c.nome,
      tipo: c.tipo,
      empresaId: c.empresaId,
      titularidade: c.titularidade,
      compensacao: c.compensacao,
      centavos: Number(saldo),
    };
  });
}
