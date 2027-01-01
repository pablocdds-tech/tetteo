import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import {
  CODIGOS_DE_CANCELAMENTO_OD,
  type CodigoDeCancelamentoOd,
} from "./andamento";
import { ErroOd } from "./config";
import { enfileirarOd } from "./fila-base";
import type { EscopoUnidadeOd } from "./seguranca";

/**
 * O QUE O PAINEL DE PEDIDOS ONLINE FAZ COM OS PEDIDOS DE APLICATIVO.
 *
 * Toda função recebe o escopo (organização e unidade) pronto. Quem confere a
 * permissão (`pdv.vender`, `pdv.cancelar`) é a camada que chama.
 */

export type PedidoOdDaEquipe = {
  id: string;
  aplicativo: string;
  displayId: string;
  estado: string;
  motivo: string | null;
  /** Itens, totais e pagamento. Nunca nome, telefone ou endereço do cliente. */
  resumo: Prisma.JsonValue;
  vendaId: string | null;
  cancelamentoPedido: boolean;
  recebidoEm: string;
  /** Avisos que o aplicativo recusou e pararam de ser tentados. */
  acoesComFalha: { tipo: string; erro: string | null }[];
};

const escopoDe = (escopo: EscopoUnidadeOd) => ({
  organizacaoId: escopo.organizacaoId,
  unidadeId: escopo.unidadeId,
});
/** Os pedidos que esperam alguma decisão da equipe. */
const precisamDaEquipe = (
  escopo: EscopoUnidadeOd,
): Prisma.OpenDeliveryPedidoWhereInput => ({
  ...escopoDe(escopo),
  OR: [
    { estado: "AGUARDANDO_EQUIPE" },
    { cancelamentoPedido: true },
    // Cancelado pelo aplicativo com venda: alguém precisa olhar a venda. Com
    // `statusEnviado: CANCELADO` a venda já foi cancelada ou a equipe já viu.
    {
      estado: "CANCELADO_APP",
      vendaId: { not: null },
      atualizadoEm: { gte: new Date(Date.now() - 12 * 3_600_000) },
      OR: [{ statusEnviado: null }, { statusEnviado: { not: "CANCELADO" } }],
    },
    { acoes: { some: { estado: "FALHOU" } } },
  ],
});
const naoEncontrado = () =>
  new ErroOd("pedido", "Este pedido não está mais esperando essa decisão.");

export async function listarPedidosOdDaEquipe(
  escopo: EscopoUnidadeOd,
): Promise<PedidoOdDaEquipe[]> {
  const pedidos = await db.openDeliveryPedido.findMany({
    where: precisamDaEquipe(escopo),
    orderBy: [{ recebidoEm: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true,
      displayId: true,
      estado: true,
      motivo: true,
      resumo: true,
      vendaId: true,
      cancelamentoPedido: true,
      recebidoEm: true,
      conexao: { select: { nome: true } },
      acoes: {
        where: { estado: "FALHOU" },
        select: { tipo: true, ultimoErro: true },
        orderBy: { criadoEm: "asc" },
      },
    },
  });
  return pedidos.map((pedido) => ({
    id: pedido.id,
    aplicativo: pedido.conexao.nome,
    displayId: pedido.displayId,
    estado: pedido.estado,
    motivo: pedido.motivo,
    resumo: pedido.resumo,
    vendaId: pedido.vendaId,
    cancelamentoPedido: pedido.cancelamentoPedido,
    recebidoEm: pedido.recebidoEm.toISOString(),
    acoesComFalha: pedido.acoes.map((acao) => ({
      tipo: acao.tipo,
      erro: acao.ultimoErro,
    })),
  }));
}

export function contarPedidosOdDaEquipe(
  escopo: EscopoUnidadeOd,
): Promise<number> {
  return db.openDeliveryPedido.count({ where: precisamDaEquipe(escopo) });
}

/**
 * "Tentar de novo": o pedido que esperava a equipe volta para o aceite
 * automático, e os avisos que tinham falhado voltam para a caixa de saída.
 */
export async function tentarDeNovoOd(
  escopo: EscopoUnidadeOd,
  pedidoId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const pedido = await tx.openDeliveryPedido.updateMany({
      where: { id: pedidoId, ...escopoDe(escopo), estado: "AGUARDANDO_EQUIPE" },
      data: { estado: "RECEBIDO", motivo: null },
    });
    const acoes = await tx.openDeliveryAcao.updateMany({
      where: { pedidoId, ...escopoDe(escopo), estado: "FALHOU" },
      data: {
        estado: "PENDENTE",
        tentativas: 0,
        proximaTentativaEm: new Date(),
        ultimoErro: null,
      },
    });
    if (!pedido.count && !acoes.count) throw naoEncontrado();
  });
}

/** "Recusar": o pedido não vira venda e o aplicativo é avisado. */
export async function recusarOd(
  escopo: EscopoUnidadeOd,
  pedidoId: string,
  motivo: string,
  codigo: CodigoDeCancelamentoOd,
): Promise<void> {
  const razao = motivo.replace(/\s+/g, " ").trim().slice(0, 200);
  if (!razao) throw new ErroOd("motivo", "Informe o motivo da recusa.");
  if (!CODIGOS_DE_CANCELAMENTO_OD.includes(codigo))
    throw new ErroOd("motivo", "Escolha um motivo de recusa válido.");
  await db.$transaction(async (tx) => {
    const onde = { id: pedidoId, ...escopoDe(escopo) };
    const mudou = await tx.openDeliveryPedido.updateMany({
      where: { ...onde, estado: "AGUARDANDO_EQUIPE" },
      data: { estado: "RECUSADO", motivo: razao, cancelamentoPedido: false },
    });
    if (!mudou.count) throw naoEncontrado();
    await enfileirarOd(
      tx,
      onde,
      "REQUEST_CANCELLATION",
      { reason: razao, code: codigo, mode: "MANUAL" },
      { reabrir: true },
    );
  });
}

/**
 * Resposta ao pedido de cancelamento do aplicativo. Aceitar não cancela a
 * venda: isso é feito antes, pela camada que chama, com a sessão de quem clicou.
 */
export async function responderCancelamentoOd(
  escopo: EscopoUnidadeOd,
  pedidoId: string,
  aceitar: boolean,
  motivoNegativa?: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const onde = { id: pedidoId, ...escopoDe(escopo) };
    const pedido = await tx.openDeliveryPedido.findFirst({
      where: { ...onde, cancelamentoPedido: true },
      select: { statusEnviado: true },
    });
    if (!pedido) throw naoEncontrado();
    const mudou = await tx.openDeliveryPedido.updateMany({
      where: { ...onde, cancelamentoPedido: true },
      data: {
        cancelamentoPedido: false,
        // Quem chama já cancelou a venda: o pedido não volta ao painel.
        ...(aceitar
          ? { estado: "CANCELADO_APP", statusEnviado: "CANCELADO" }
          : {}),
      },
    });
    if (!mudou.count) throw naoEncontrado();
    if (aceitar)
      await enfileirarOd(
        tx,
        onde,
        "ACCEPT_CANCELLATION",
        {},
        { reabrir: true },
      );
    else
      await enfileirarOd(
        tx,
        onde,
        "DENY_CANCELLATION",
        {
          reason: (
            motivoNegativa?.replace(/\s+/g, " ").trim() ||
            "O pedido já estava em andamento."
          ).slice(0, 200),
          // `RequestDenied.code` só tem estes dois valores.
          code: ["SAIU_ENTREGA", "ENTREGUE"].includes(
            pedido.statusEnviado ?? "",
          )
            ? "OUT_FOR_DELIVERY"
            : "DISH_ALREADY_DONE",
        },
        { reabrir: true },
      );
  });
}

/**
 * "Já vi": tira o pedido do painel sem avisar nada ao aplicativo. Vale para o
 * pedido que o aplicativo cancelou (a venda foi cancelada ou a equipe decidiu
 * mantê-la) e para os avisos que o aplicativo recusou de vez.
 */
export async function encerrarAvisoOd(
  escopo: EscopoUnidadeOd,
  pedidoId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const pedido = await tx.openDeliveryPedido.updateMany({
      where: { id: pedidoId, ...escopoDe(escopo), estado: "CANCELADO_APP" },
      data: { statusEnviado: "CANCELADO" },
    });
    const acoes = await tx.openDeliveryAcao.updateMany({
      where: { pedidoId, ...escopoDe(escopo), estado: "FALHOU" },
      data: { estado: "DISPENSADA" },
    });
    if (!pedido.count && !acoes.count) throw naoEncontrado();
  });
}

/** O pedido de aplicativo por trás de uma venda, ou nulo. */
export async function pedidoOdDaVenda(
  escopo: EscopoUnidadeOd,
  vendaId: string,
): Promise<{
  id: string;
  aplicativo: string;
  displayId: string;
  estado: string;
  cancelamentoPedido: boolean;
} | null> {
  const pedido = await db.openDeliveryPedido.findFirst({
    where: { vendaId, ...escopoDe(escopo) },
    select: {
      id: true,
      displayId: true,
      estado: true,
      cancelamentoPedido: true,
      conexao: { select: { nome: true } },
    },
  });
  return pedido
    ? {
        id: pedido.id,
        aplicativo: pedido.conexao.nome,
        displayId: pedido.displayId,
        estado: pedido.estado,
        cancelamentoPedido: pedido.cancelamentoPedido,
      }
    : null;
}
