import { db } from "@/server/db";
import { ErroCw } from "./config";
import { lerConfiguracaoCw } from "./configuracao";
import { painelMapeamentosCw } from "./mapeamentos";
import type { EscopoCw } from "./seguranca";

export type SaudeCw = "SAUDAVEL" | "ATENCAO" | "PARADA";

/** Indicador de saúde, calculado só com o que está gravado. */
export function saudeCw(
  r: {
    ativo: boolean;
    ultimoErro: string | null;
    falhasSeguidas: number;
    ultimaReconciliacaoEm: Date | null;
  },
  pendencias: { falhos: number; divergencias: number; revisao: number },
  recebe: boolean,
  agora = Date.now(),
): SaudeCw {
  if (
    !r.ativo ||
    r.ultimoErro === "reconectar" ||
    r.ultimoErro === "identidade"
  )
    return "PARADA";
  const atrasada =
    recebe &&
    (!r.ultimaReconciliacaoEm ||
      agora - r.ultimaReconciliacaoEm.getTime() > 10 * 60_000);
  return r.falhasSeguidas > 0 ||
    atrasada ||
    pendencias.falhos + pendencias.divergencias + pendencias.revisao > 0
    ? "ATENCAO"
    : "SAUDAVEL";
}

/** Tudo que a tela de monitoramento mostra. Nenhum dado pessoal ou credencial. */
export async function painelIntegracaoCw(scope: EscopoCw) {
  const unidade = {
    organizacaoId: scope.organizacaoId,
    unidadeId: scope.unidadeId,
  };
  const ativos = await db.cardapioWebRecebimento.findMany({
    where: { ...unidade, ativo: true },
    orderBy: { criadoEm: "asc" },
  });
  const row = ativos.find((r) => r.ambiente === "producao") ?? ativos[0];
  if (!row) return null;
  const rid = { recebimentoId: row.id };
  const [
    configuracao,
    pedidos,
    pendentes,
    falhos,
    saidas,
    divergencias,
    eventos,
    execucoes,
    importacoes,
    vinculos,
    mapeamentos,
  ] = await Promise.all([
    lerConfiguracaoCw(db, unidade, row.ambiente),
    db.cardapioWebPedido.count({ where: rid }),
    db.cardapioWebEvento.count({ where: { ...rid, estado: "PENDENTE" } }),
    db.cardapioWebEvento.count({ where: { ...rid, estado: "FALHOU" } }),
    db.cardapioWebSaida.findMany({
      where: { ...rid, estado: { not: "CONCLUIDA" } },
      orderBy: { criadoEm: "desc" },
      take: 30,
      select: {
        id: true,
        estado: true,
        tentativas: true,
        ultimoErro: true,
        detalheErro: true,
        proximaTentativaEm: true,
        criadoEm: true,
        vinculo: { select: { numero: true } },
      },
    }),
    db.cardapioWebDivergencia.findMany({
      where: { ...rid, estado: "ABERTA" },
      orderBy: { criadoEm: "desc" },
      take: 50,
      select: {
        id: true,
        tipo: true,
        orderId: true,
        detalhe: true,
        criadoEm: true,
      },
    }),
    db.cardapioWebEvento.findMany({
      where: rid,
      orderBy: { recebidoEm: "desc" },
      take: 40,
      select: {
        id: true,
        origem: true,
        tipo: true,
        orderId: true,
        statusInformado: true,
        estado: true,
        tentativas: true,
        ultimoErro: true,
        recebidoEm: true,
      },
    }),
    db.cardapioWebExecucao.findMany({
      where: rid,
      orderBy: { iniciadaEm: "desc" },
      take: 10,
      select: { tipo: true, iniciadaEm: true, lidos: true, novos: true },
    }),
    db.cardapioWebImportacao.findMany({
      where: rid,
      orderBy: { criadoEm: "desc" },
      take: 5,
    }),
    db.cardapioWebVinculo.findMany({
      where: rid,
      orderBy: { criadoEm: "desc" },
      take: 20,
      select: {
        id: true,
        numero: true,
        estado: true,
        orderId: true,
        statusRemoto: true,
        marcoEnviado: true,
        criadoEm: true,
      },
    }),
    painelMapeamentosCw(scope, row),
  ]);
  const revisao = saidas.filter((s) =>
    ["REVISAO", "FALHOU"].includes(s.estado),
  ).length;
  return {
    recebimento: {
      id: row.id,
      ambiente: row.ambiente,
      merchantId: row.merchantId,
      merchantNome: row.merchantNome,
      autenticacao: row.autenticacao,
      ultimoEventoEm: row.ultimoEventoEm,
      ultimaReconciliacaoEm: row.ultimaReconciliacaoEm,
      ultimoErro: row.ultimoErro,
      falhasSeguidas: row.falhasSeguidas,
      cadastrosEm: row.cadastrosEm,
    },
    saude: saudeCw(
      row,
      { falhos, divergencias: divergencias.length, revisao },
      configuracao.efetivas.receberPedidos,
    ),
    configuracao,
    contagens: { pedidos, pendentes, falhos, revisao },
    saidas,
    divergencias,
    eventos,
    execucoes,
    importacoes,
    vinculos,
    mapeamentos,
  };
}

/** Pedidos criados no Tetteo nas últimas 24 horas que ainda não foram enviados. */
export async function candidatosDeEnvioCw(
  scope: EscopoCw,
  recebimentoId: string,
) {
  const unidade = {
    organizacaoId: scope.organizacaoId,
    unidadeId: scope.unidadeId,
  };
  const enviados = await db.cardapioWebVinculo.findMany({
    where: { recebimentoId },
    orderBy: { criadoEm: "desc" },
    take: 500,
    select: { pdvPedidoId: true },
  });
  return db.pdvPedido.findMany({
    where: {
      ...unidade,
      vendaId: { not: null },
      agendadoPara: null,
      status: { notIn: ["CANCELADO", "ENTREGUE", "AGENDADO"] },
      criadoEm: { gt: new Date(Date.now() - 24 * 3_600_000) },
      id: { notIn: enviados.map((e) => e.pdvPedidoId) },
    },
    orderBy: { criadoEm: "desc" },
    take: 20,
    select: { id: true, numero: true, status: true, criadoEm: true },
  });
}

/** Devolve à fila eventos ou envios parados. Envio incerto nunca é reenviado às cegas. */
export async function reprocessarCw(
  scope: EscopoCw,
  alvo: "evento" | "eventos" | "saida",
  id?: string,
) {
  const unidade = {
    organizacaoId: scope.organizacaoId,
    unidadeId: scope.unidadeId,
  };
  const quantos = await db.$transaction(async (tx) => {
    let n = 0;
    if (alvo === "saida") {
      // Volta como "incerta": a fila confere no fornecedor antes de criar.
      n = (
        await tx.cardapioWebSaida.updateMany({
          where: {
            ...unidade,
            id: id ?? "",
            estado: { in: ["REVISAO", "INCERTA"] },
            cargaCifrada: { not: null },
          },
          data: {
            estado: "INCERTA",
            tentativas: 0,
            ultimoErro: null,
            proximaTentativaEm: new Date(),
          },
        })
      ).count;
      if (n)
        await tx.cardapioWebVinculo.updateMany({
          where: { ...unidade, saidas: { some: { id } }, orderId: null },
          data: { estado: "PENDENTE" },
        });
    } else
      n = (
        await tx.cardapioWebEvento.updateMany({
          where: {
            ...unidade,
            ...(alvo === "evento" ? { id: id ?? "" } : {}),
            estado:
              alvo === "evento" ? { in: ["FALHOU", "PENDENTE"] } : "FALHOU",
          },
          data: {
            estado: "PENDENTE",
            tentativas: 0,
            proximaTentativaEm: new Date(),
          },
        })
      ).count;
    await tx.auditoria.create({
      data: {
        ...unidade,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebRecebimento",
        entidadeId: id ?? "lote",
        acao: "ALTEROU",
        valoresDepois: { estado: "REPROCESSAMENTO", alvo, quantos: n },
      },
    });
    return n;
  });
  if (!quantos)
    throw new ErroCw("reprocessar", "Nada para reprocessar nesse estado.");
  return quantos;
}
