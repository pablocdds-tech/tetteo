import type { SituacaoDaVenda } from "@/lib/pedido-aplicativo";
import type { TipoDeAcaoOd } from "./client";

/**
 * DO ANDAMENTO DO PDV PARA O QUE O APLICATIVO PRECISA OUVIR.
 *
 * Função pura: compara o último status já avisado com o status de agora e
 * devolve as ações a enfileirar, na ordem em que devem sair.
 */

const ORDEM: Record<string, number> = {
  AGENDADO: 0,
  COZINHA: 1,
  AGUARDANDO_COLETA: 2,
  SAIU_ENTREGA: 3,
  ENTREGUE: 4,
};
/** `RequestCancelled.code` do contrato 1.7.1. */
export const CODIGOS_DE_CANCELAMENTO_OD = [
  "SYSTEMIC_ISSUES",
  "DUPLICATE_APPLICATION",
  "UNAVAILABLE_ITEM",
  "RESTAURANT_WITHOUT_DELIVERY_PERSON",
  "OUTDATED_MENU",
  "ORDER_OUTSIDE_THE_DELIVERY_AREA",
  "BLOCKED_CUSTOMER",
  "OUTSIDE_DELIVERY_HOURS",
  "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
  "RISK_AREA",
  "DELIVERY_PROBLEM",
] as const;
export type CodigoDeCancelamentoOd =
  (typeof CODIGOS_DE_CANCELAMENTO_OD)[number];

export type PassoDoAndamentoOd = {
  acoes: { tipo: TipoDeAcaoOd; corpo: Record<string, unknown> }[];
  statusEnviado: string;
  /** Novo estado do pedido, quando muda. */
  estado?: "CONCLUIDO" | "CANCELADO_APP";
};

export function andamentoOd(
  pedido: {
    statusEnviado: string | null;
    modalidade: string;
    enviarEntregue: boolean;
    /** O aplicativo pediu o cancelamento e a equipe ainda não respondeu. */
    cancelamentoPedido: boolean;
  },
  situacao: Pick<SituacaoDaVenda, "status" | "motivoCancelamento">,
): PassoDoAndamentoOd | null {
  const { status } = situacao;
  if (status === pedido.statusEnviado) return null;
  if (status === "CANCELADO") {
    // A venda foi cancelada a pedido do aplicativo: é um aceite, não um pedido.
    if (pedido.cancelamentoPedido)
      return {
        acoes: [{ tipo: "ACCEPT_CANCELLATION", corpo: {} }],
        statusEnviado: status,
        estado: "CANCELADO_APP",
      };
    return {
      acoes: [
        {
          tipo: "REQUEST_CANCELLATION",
          corpo: {
            reason: (
              situacao.motivoCancelamento?.replace(/\s+/g, " ").trim() ||
              "Pedido cancelado pelo restaurante."
            ).slice(0, 200),
            code: "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT" satisfies CodigoDeCancelamentoOd,
            mode: "MANUAL",
          },
        },
      ],
      statusEnviado: status,
      estado: "CONCLUIDO",
    };
  }
  const antes = ORDEM[pedido.statusEnviado ?? "COZINHA"] ?? 1;
  const agora = ORDEM[status];
  // Voltar um passo no PDV não desfaz o que o aplicativo já ouviu.
  if (agora === undefined || agora <= antes) return null;
  const retirada = pedido.modalidade === "RETIRADA";
  const acoes: PassoDoAndamentoOd["acoes"] = [];
  if (status === "AGUARDANDO_COLETA")
    acoes.push({ tipo: "READY_FOR_PICKUP", corpo: {} });
  // Retirada nunca "sai para entrega": o aviso é o de pronto para retirar.
  if (status === "SAIU_ENTREGA")
    acoes.push({ tipo: retirada ? "READY_FOR_PICKUP" : "DISPATCH", corpo: {} });
  if (status === "ENTREGUE") {
    // Se o PDV pulou a etapa anterior, o aplicativo ouve as duas, em ordem.
    if (retirada && antes < 2)
      acoes.push({ tipo: "READY_FOR_PICKUP", corpo: {} });
    if (!retirada && antes < 3) acoes.push({ tipo: "DISPATCH", corpo: {} });
    if (pedido.enviarEntregue) acoes.push({ tipo: "DELIVERED", corpo: {} });
    return { acoes, statusEnviado: status, estado: "CONCLUIDO" };
  }
  return { acoes, statusEnviado: status };
}
