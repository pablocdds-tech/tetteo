import { z } from "zod";
import type { CodigoDeCancelamentoOd } from "@/connectors/opendelivery/andamento";
import type { PedidoOdDaEquipe } from "@/connectors/opendelivery/fila";
import type { SituacaoDaVenda } from "@/lib/pedido-aplicativo";

/**
 * DO PEDIDO DE APLICATIVO PARA O CARTÃO QUE A EQUIPE LÊ.
 *
 * Função pura: decide o que está errado, em palavras de balcão, e quais botões
 * o cartão oferece. Nada aqui leva nome, telefone ou endereço do cliente — o
 * resumo guardado pelo conector já não tem esses dados.
 */

export type CartaoDeAplicativo = {
  id: string;
  aplicativo: string;
  displayId: string;
  recebidoEm: string;
  /**
   * EQUIPE: não deu para aceitar sozinho. CANCELAMENTO: o aplicativo pediu
   * para cancelar. CANCELADO: o aplicativo cancelou e existe venda no PDV.
   * FALHA: um aviso ao aplicativo foi recusado de vez.
   */
  tipo: "EQUIPE" | "CANCELAMENTO" | "CANCELADO" | "FALHA";
  aviso: string;
  /** Avisos que não chegaram ao aplicativo, um por linha. */
  falhas: string[];
  modalidade: string | null;
  itens: { nome: string; quantidade: number; opcoes: string[] }[];
  totalCentavos: number | null;
  pagamento: string | null;
  agendadoPara: string | null;
  /** Existe venda no PDV que ainda não foi cancelada. */
  vendaAberta: boolean;
  /** O pedido ainda não saiu da cozinha: os ingredientes podem voltar. */
  podeDevolver: boolean;
};

const esquemaResumo = z.object({
  modalidade: z.string().optional(),
  itens: z
    .array(
      z.object({
        nome: z.string(),
        quantidade: z.number(),
        opcoes: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  totalCentavos: z.number().optional(),
  pagamento: z
    .object({
      pagoCentavos: z.number(),
      pendenteCentavos: z.number(),
      descricao: z.string().default(""),
    })
    .optional(),
  agendadoPara: z.string().nullish(),
});

const MODALIDADES: Record<string, string> = {
  ENTREGA: "Entrega",
  RETIRADA: "Retirada",
  MESA: "Mesa",
};
const ETAPAS: Record<string, string> = {
  CONFIRM: "que o pedido foi aceito",
  READY_FOR_PICKUP: "que o pedido ficou pronto",
  DISPATCH: "que o pedido saiu para entrega",
  DELIVERED: "que o pedido foi entregue",
  REQUEST_CANCELLATION: "que o pedido foi cancelado pela loja",
  ACCEPT_CANCELLATION: "que o cancelamento foi aceito",
  DENY_CANCELLATION: "que o cancelamento foi negado",
};
const CAUSAS: Record<string, string> = {
  contrato: "o aplicativo recusou a chamada",
  permissao: "o aplicativo não autorizou esta loja",
  indisponivel: "o aplicativo não respondeu",
  interno: "houve uma falha no Tetteo",
};

const moeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

function pagamentoNaTela(
  pagamento: z.infer<typeof esquemaResumo>["pagamento"],
) {
  if (!pagamento) return null;
  const { pagoCentavos, pendenteCentavos, descricao } = pagamento;
  const situacao =
    pendenteCentavos <= 0
      ? "Pago no aplicativo"
      : pagoCentavos <= 0
        ? `A receber na entrega: ${moeda(pendenteCentavos)}`
        : `Pago em parte; falta receber ${moeda(pendenteCentavos)}`;
  return descricao ? `${situacao}. ${descricao}` : situacao;
}

export function cartoesDeAplicativos(
  pedidos: PedidoOdDaEquipe[],
  situacoes: SituacaoDaVenda[],
): CartaoDeAplicativo[] {
  const porVenda = new Map(situacoes.map((s) => [s.vendaId, s.status]));
  return pedidos.flatMap((pedido): CartaoDeAplicativo[] => {
    const status = pedido.vendaId ? porVenda.get(pedido.vendaId) : undefined;
    const vendaAberta = !!pedido.vendaId && status !== "CANCELADO";
    const falhas = pedido.acoesComFalha.map(
      (falha) =>
        `Não consegui avisar o aplicativo ${ETAPAS[falha.tipo] ?? "de uma etapa do pedido"}: ${CAUSAS[falha.erro ?? ""] ?? "o aplicativo não aceitou"}.`,
    );
    let tipo: CartaoDeAplicativo["tipo"];
    let aviso: string;
    if (pedido.cancelamentoPedido) {
      tipo = "CANCELAMENTO";
      aviso = "O aplicativo pediu para cancelar este pedido.";
    } else if (pedido.estado === "AGUARDANDO_EQUIPE") {
      tipo = "EQUIPE";
      aviso =
        pedido.motivo?.trim() ||
        "Não foi possível aceitar este pedido automaticamente.";
    } else if (pedido.estado === "CANCELADO_APP" && pedido.vendaId) {
      tipo = "CANCELADO";
      aviso = vendaAberta
        ? "O aplicativo cancelou este pedido e a venda continua aberta no PDV."
        : "O aplicativo cancelou este pedido. A venda já está cancelada no PDV.";
    } else if (falhas.length) {
      tipo = "FALHA";
      aviso = "O pedido segue normalmente no PDV, mas o aplicativo não soube.";
    } else return [];
    const resumo = esquemaResumo.safeParse(pedido.resumo);
    const dados = resumo.success ? resumo.data : null;
    return [
      {
        id: pedido.id,
        aplicativo: pedido.aplicativo,
        displayId: pedido.displayId,
        recebidoEm: pedido.recebidoEm,
        tipo,
        aviso,
        falhas,
        modalidade: dados?.modalidade
          ? (MODALIDADES[dados.modalidade] ?? null)
          : null,
        itens: dados?.itens ?? [],
        totalCentavos: dados?.totalCentavos ?? null,
        pagamento: pagamentoNaTela(dados?.pagamento),
        agendadoPara: dados?.agendadoPara ?? null,
        vendaAberta,
        podeDevolver:
          vendaAberta &&
          (status === undefined ||
            status === "COZINHA" ||
            status === "AGENDADO"),
      },
    ];
  });
}

/** Motivos de recusa, cada um com o código que o padrão aceita. */
export const MOTIVOS_DE_RECUSA = [
  { codigo: "UNAVAILABLE_ITEM", texto: "Um item do pedido acabou." },
  {
    codigo: "ORDER_OUTSIDE_THE_DELIVERY_AREA",
    texto: "O endereço fica fora da nossa área de entrega.",
  },
  {
    codigo: "RESTAURANT_WITHOUT_DELIVERY_PERSON",
    texto: "Estamos sem entregador no momento.",
  },
  { codigo: "OUTSIDE_DELIVERY_HOURS", texto: "Já estamos fechando." },
  {
    codigo: "OUTDATED_MENU",
    texto: "O cardápio do aplicativo está desatualizado.",
  },
  {
    codigo: "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
    texto: "Tivemos um problema na loja e não conseguimos atender.",
  },
  { codigo: "DUPLICATE_APPLICATION", texto: "O pedido chegou repetido." },
] as const satisfies readonly {
  codigo: CodigoDeCancelamentoOd;
  texto: string;
}[];

/** Motivos para negar o cancelamento; o padrão só conhece estes dois. */
export const MOTIVOS_DE_NEGATIVA = [
  "O pedido já está pronto.",
  "O pedido já saiu para entrega.",
] as const;
