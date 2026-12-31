import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { ErroCw } from "./config";
import type { EscopoCw } from "./seguranca";

export const TIPOS_DIVERGENCIA_CW = {
  ECO_SEM_VINCULO:
    "Pedido criado por integração chegou sem vínculo com um envio do Tetteo",
  ENVIO_INCERTO: "Envio sem confirmação: não se sabe se o pedido foi criado",
  ENVIO_RECUSADO: "A Cardápio Web recusou o pedido enviado",
  STATUS_RECUSADO: "A Cardápio Web não aceitou a mudança de etapa",
  STATUS_DESCONHECIDO: "Pedido chegou com um status que o Tetteo não conhece",
  LACUNA: "Período sem sincronização maior que a janela de recuperação",
  CANCELADO_NA_ORIGEM: "Pedido enviado foi cancelado na Cardápio Web",
} as const;
export type TipoDivergenciaCw = keyof typeof TIPOS_DIVERGENCIA_CW;

type Alvo = { id: string; organizacaoId: string; unidadeId: string };

/** Abre a divergência uma única vez por chave. O detalhe não leva dados pessoais. */
export async function abrirDivergenciaCw(
  tx: Prisma.TransactionClient,
  row: Alvo,
  tipo: TipoDivergenciaCw,
  chave: string,
  dados: {
    orderId?: number;
    vinculoId?: string;
    detalhe: Prisma.InputJsonValue;
  },
) {
  await tx.cardapioWebDivergencia.createMany({
    skipDuplicates: true,
    data: [
      {
        organizacaoId: row.organizacaoId,
        unidadeId: row.unidadeId,
        recebimentoId: row.id,
        tipo,
        chave,
        orderId: dados.orderId,
        vinculoId: dados.vinculoId,
        detalhe: dados.detalhe,
      },
    ],
  });
}

/**
 * Resolve uma divergência. Para o eco sem vínculo há duas saídas que mudam o
 * sistema: "VINCULAR" (é o pedido enviado pelo Tetteo) e "PEDIDO_DISTINTO"
 * (é outro pedido e deve entrar normalmente). As demais só registram a decisão.
 */
export async function resolverDivergenciaCw(
  scope: EscopoCw,
  id: string,
  resolucao: "IGNORAR" | "VINCULAR" | "PEDIDO_DISTINTO" | "RESOLVIDA",
  vinculoId?: string,
) {
  await db.$transaction(async (tx) => {
    const d = await tx.cardapioWebDivergencia.findFirst({
      where: {
        id,
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        estado: "ABERTA",
      },
    });
    if (!d)
      throw new ErroCw(
        "divergencia",
        "Divergência não encontrada ou já resolvida.",
      );
    if (resolucao === "VINCULAR" || resolucao === "PEDIDO_DISTINTO") {
      if (d.tipo !== "ECO_SEM_VINCULO" || !d.orderId)
        throw new ErroCw(
          "divergencia",
          "Essa saída só vale para pedido sem vínculo.",
        );
      if (resolucao === "VINCULAR") {
        const vinculo = await tx.cardapioWebVinculo.findFirst({
          where: {
            id: vinculoId ?? "",
            recebimentoId: d.recebimentoId,
            orderId: null,
          },
        });
        if (!vinculo)
          throw new ErroCw(
            "divergencia",
            "Escolha um envio do Tetteo ainda sem pedido remoto.",
          );
        await tx.cardapioWebVinculo.update({
          where: { id: vinculo.id },
          data: { orderId: d.orderId, estado: "CRIADO" },
        });
        await tx.cardapioWebSaida.updateMany({
          where: { vinculoId: vinculo.id, estado: { not: "CONCLUIDA" } },
          data: {
            estado: "CONCLUIDA",
            concluidaEm: new Date(),
            cargaCifrada: null,
          },
        });
      }
      // Reabre o processamento do pedido já com a decisão registrada.
      await tx.cardapioWebEvento.createMany({
        skipDuplicates: true,
        data: [
          {
            organizacaoId: d.organizacaoId,
            unidadeId: d.unidadeId,
            recebimentoId: d.recebimentoId,
            eventId: `revisao:${d.id}`,
            origem: "REPROCESSAMENTO",
            tipo: "REVISAO",
            orderId: d.orderId,
            statusInformado: "revisao",
            ocorridoEm: new Date(),
          },
        ],
      });
    }
    await tx.cardapioWebDivergencia.update({
      where: { id: d.id },
      data: {
        estado: resolucao === "IGNORAR" ? "IGNORADA" : "RESOLVIDA",
        resolucao,
        resolvidaPorId: scope.usuarioId,
        resolvidaEm: new Date(),
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebDivergencia",
        entidadeId: d.id,
        acao: "ALTEROU",
        valoresDepois: { tipo: d.tipo, resolucao },
      },
    });
  });
}
