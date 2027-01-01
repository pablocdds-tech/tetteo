import type { CodigoDeCancelamentoOd } from "@/connectors/opendelivery/andamento";
import { ErroOd } from "@/connectors/opendelivery/config";
import {
  encerrarAvisoOd,
  listarPedidosOdDaEquipe,
  recusarOd,
  responderCancelamentoOd,
  tentarDeNovoOd,
  type PedidoOdDaEquipe,
} from "@/connectors/opendelivery/fila";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { exigirEscopo } from "@/modules/pdv/services/escopo";
import { cancelarVenda } from "@/modules/pdv/services/pdv";
import { db } from "@/server/db";

/**
 * O QUE A EQUIPE DECIDE SOBRE UM PEDIDO DE APLICATIVO, em Pedidos online.
 *
 * Cada função confere a permissão do PDV, age só na unidade da sessão e deixa
 * uma linha de auditoria sem nenhum dado do cliente. Cancelar a venda é feito
 * pelo PDV, com a sessão de quem clicou; o conector só avisa o aplicativo.
 */

type Escopo = { organizacaoId: string; unidadeId: string };
export type DestinoDoEstoque = "DEVOLVER" | "PERDA";

async function auditar(
  ctx: ContextoSessao,
  escopo: Escopo,
  pedidoId: string,
  estado: string,
) {
  await db.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade: "OpenDeliveryPedido",
      entidadeId: pedidoId,
      acao: "ALTEROU",
      valoresDepois: { estado },
    },
  });
}

async function pedidoDoPainel(
  escopo: Escopo,
  pedidoId: string,
): Promise<PedidoOdDaEquipe> {
  const pedido = (await listarPedidosOdDaEquipe(escopo)).find(
    (p) => p.id === pedidoId,
  );
  if (!pedido)
    throw new ErroOd(
      "pedido",
      "Este pedido não está mais esperando essa decisão.",
    );
  return pedido;
}

/**
 * Cancela no PDV a venda de um pedido de aplicativo. Venda que já estava
 * cancelada não é erro. Ingrediente só volta ao estoque enquanto o pedido
 * ainda não saiu da cozinha, como na tela de pedidos do PDV.
 */
async function cancelarVendaDoPedido(
  ctx: ContextoSessao,
  escopo: Escopo,
  pedido: PedidoOdDaEquipe,
  destino: DestinoDoEstoque,
) {
  if (!pedido.vendaId) return;
  const [venda, card] = await Promise.all([
    db.pdvVenda.findFirst({
      where: { ...escopo, id: pedido.vendaId },
      select: { status: true, versaoFinanceira: true },
    }),
    db.pdvPedido.findFirst({
      where: { ...escopo, vendaId: pedido.vendaId },
      select: { id: true, versao: true, status: true },
    }),
  ]);
  if (!venda || venda.status === "CANCELADA") return;
  const naCozinha = !card || ["COZINHA", "AGENDADO"].includes(card.status);
  await cancelarVenda(ctx, {
    vendaId: pedido.vendaId,
    motivo:
      `Cancelado pelo aplicativo ${pedido.aplicativo}, pedido ${pedido.displayId}`
        .replace(/\s+/g, " ")
        .slice(0, 300),
    destinoEstoque: naCozinha ? destino : "PERDA",
    versaoFinanceira: venda.versaoFinanceira,
    ...(card ? { pedidoId: card.id, versaoPedido: card.versao } : {}),
  });
}

/** "Tentar de novo": volta para o aceite automático e para a caixa de saída. */
export async function tentarDeNovoPedidoOd(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  await tentarDeNovoOd(escopo, id);
  await auditar(ctx, escopo, id, "NOVA_TENTATIVA");
}

/** "Recusar": o pedido não vira venda e o aplicativo é avisado do motivo. */
export async function recusarPedidoOd(
  ctx: ContextoSessao,
  id: string,
  motivo: string,
  codigo: CodigoDeCancelamentoOd,
) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  await recusarOd(escopo, id, motivo, codigo);
  await auditar(ctx, escopo, id, "RECUSADO_PELA_EQUIPE");
}

/**
 * Resposta ao pedido de cancelamento do aplicativo. Aceitar cancela primeiro a
 * venda no PDV (exige `pdv.cancelar`) e só depois avisa o aplicativo: se a
 * venda não puder ser cancelada, o aplicativo não ouve um aceite falso.
 */
export async function responderCancelamentoPedidoOd(
  ctx: ContextoSessao,
  id: string,
  aceitar: boolean,
  opcoes: { motivo?: string; destino?: DestinoDoEstoque } = {},
) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  if (aceitar) {
    const pedido = await pedidoDoPainel(escopo, id);
    if (!pedido.cancelamentoPedido)
      throw new ErroOd(
        "pedido",
        "Este pedido não está mais esperando essa decisão.",
      );
    await cancelarVendaDoPedido(ctx, escopo, pedido, opcoes.destino ?? "PERDA");
  }
  try {
    await responderCancelamentoOd(escopo, id, aceitar, opcoes.motivo);
  } catch (erro) {
    // A fila viu a venda cancelada antes e já mandou o aceite ao aplicativo.
    if (!aceitar || !(erro instanceof ErroOd) || erro.codigo !== "pedido")
      throw erro;
  }
  await auditar(
    ctx,
    escopo,
    id,
    aceitar ? "CANCELAMENTO_ACEITO" : "CANCELAMENTO_NEGADO",
  );
}

/** O aplicativo já cancelou o pedido; a equipe cancela a venda que ficou. */
export async function cancelarVendaDoPedidoCanceladoOd(
  ctx: ContextoSessao,
  id: string,
  destino: DestinoDoEstoque = "PERDA",
) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  const pedido = await pedidoDoPainel(escopo, id);
  if (pedido.estado !== "CANCELADO_APP" || !pedido.vendaId)
    throw new ErroOd(
      "pedido",
      "Este pedido não está mais esperando essa decisão.",
    );
  await cancelarVendaDoPedido(ctx, escopo, pedido, destino);
  await encerrarAvisoOd(escopo, id);
  await auditar(ctx, escopo, id, "VENDA_CANCELADA_APOS_APLICATIVO");
}

/** "Já vi": o aviso sai do painel; nada muda na venda nem no aplicativo. */
export async function encerrarAvisoDoPedidoOd(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  await encerrarAvisoOd(escopo, id);
  await auditar(ctx, escopo, id, "AVISO_ENCERRADO_PELA_EQUIPE");
}
