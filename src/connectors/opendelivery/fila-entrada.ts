import type { OpenDeliveryEvento, Prisma } from "@prisma/client";
import { db } from "@/server/db";
import {
  ErroOd,
  esperaOd,
  EVENTOS_POR_PASSAGEM_OD,
  INTERVALO_POLLING_OD_MS,
  TENTATIVAS_EVENTO_OD,
} from "./config";
import {
  codigoDoErroOd,
  conferirConcessaoOd,
  daConexao,
  enfileirarOd,
  ERROS_DA_CONEXAO_OD,
  type PassagemOd,
} from "./fila-base";
import { resumirPedidoOd } from "./pedido";
import { cifrarOd, contextoOd } from "./seguranca";

/**
 * O QUE CHEGA DO APLICATIVO: consulta de eventos e a caixa de entrada.
 */

/** Passo 1: conexão sem aviso pergunta ao aplicativo o que aconteceu. */
export async function consultarEventosOd(p: PassagemOd) {
  const { conexao } = p;
  if (!conexao.usarPolling) return;
  if (
    conexao.ultimaConsultaEm &&
    conexao.ultimaConsultaEm.getTime() > Date.now() - INTERVALO_POLLING_OD_MS
  )
    return;
  await conferirConcessaoOd(db, p);
  await db.openDeliveryConexao.updateMany({
    where: { id: conexao.id, ...p.escopo },
    data: { ultimaConsultaEm: new Date() },
  });
  try {
    const eventos = (await p.cliente.polling()).slice(0, 500);
    if (!eventos.length) return;
    await db.$transaction(async (tx) => {
      await conferirConcessaoOd(tx, p);
      await tx.openDeliveryEvento.createMany({
        skipDuplicates: true,
        data: eventos.map((evento) => ({
          ...daConexao(p),
          eventId: evento.eventId,
          origem: "POLLING",
          tipo: evento.eventType,
          orderId: evento.orderId,
          ocorridoEm: new Date(evento.createdAt),
        })),
      });
      await tx.openDeliveryConexao.updateMany({
        where: { id: conexao.id, ...p.escopo },
        data: { ultimoEventoEm: new Date() },
      });
    });
    // Só confirma depois de gravado: evento confirmado não volta na consulta.
    await p.cliente.confirmarEventos(
      eventos.map((evento) => ({
        id: evento.eventId,
        orderId: evento.orderId,
        eventType: evento.eventType,
      })),
    );
    await db.openDeliveryEvento.updateMany({
      where: {
        ...daConexao(p),
        eventId: { in: eventos.map((evento) => evento.eventId) },
        confirmadoEm: null,
      },
      data: { confirmadoEm: new Date() },
    });
  } catch (erro) {
    const codigo = codigoDoErroOd(erro);
    if (ERROS_DA_CONEXAO_OD.includes(codigo)) throw erro;
    // A consulta falhar não impede de tratar o que já está na caixa.
    p.avisos.push(codigo);
  }
}

/**
 * Traz o pedido do aplicativo e grava, se ainda não existe. O endereço sai da
 * conexão, nunca do `orderURL` do evento, e a loja do pedido tem de ser esta.
 */
async function garantirPedido(
  p: PassagemOd,
  orderId: string,
  estadoInicial: "RECEBIDO" | "CANCELADO_APP",
) {
  const onde = {
    conexaoId_orderId: { conexaoId: p.conexao.id, orderId },
  };
  const existente = await db.openDeliveryPedido.findUnique({ where: onde });
  if (existente) return existente;
  const order = await p.cliente.pedido(orderId);
  if (order.merchant.id !== p.merchantId)
    throw new ErroOd(
      "identidade",
      "O pedido não pertence à loja desta conexão.",
    );
  await db.$transaction(async (tx) => {
    await conferirConcessaoOd(tx, p);
    await tx.openDeliveryPedido.createMany({
      skipDuplicates: true,
      data: [
        {
          ...daConexao(p),
          orderId,
          displayId: order.displayId.slice(0, 60),
          estado: estadoInicial,
          detalheCifrado: cifrarOd(
            JSON.stringify(order),
            contextoOd(p.escopo, p.conexao.id, "pedido"),
          ),
          resumo: resumirPedidoOd(
            order,
            p.fusoHorario,
          ) as Prisma.InputJsonObject,
          criadoNoAplicativoEm: new Date(order.createdAt),
        },
      ],
    });
  });
  return db.openDeliveryPedido.findUniqueOrThrow({ where: onde });
}

async function tratarEvento(p: PassagemOd, evento: OpenDeliveryEvento) {
  const concluir = (estado: "PROCESSADO" | "IGNORADO") =>
    ({
      where: { id: evento.id, ...daConexao(p) },
      data: { estado, processadoEm: new Date(), ultimoErro: null },
    }) as const;
  const escopoDoPedido = (id: string) => ({ id, ...daConexao(p) });

  if (evento.tipo === "CREATED") {
    await garantirPedido(p, evento.orderId, "RECEBIDO");
    await db.openDeliveryEvento.updateMany(concluir("PROCESSADO"));
    return;
  }
  const cancelamento =
    evento.tipo === "CANCELLED" || evento.tipo === "ORDER_CANCELLATION_REQUEST";
  if (!cancelamento && evento.tipo !== "CONCLUDED") {
    await db.openDeliveryEvento.updateMany(concluir("IGNORADO"));
    return;
  }
  const conhecido = await db.openDeliveryPedido.findUnique({
    where: {
      conexaoId_orderId: { conexaoId: p.conexao.id, orderId: evento.orderId },
    },
  });
  if (!conhecido && !cancelamento) {
    // Concluído de um pedido que nunca entrou aqui: nada a fazer.
    await db.openDeliveryEvento.updateMany(concluir("IGNORADO"));
    return;
  }
  // Cancelamento de pedido ainda desconhecido: entra já cancelado, para o
  // aceite automático nunca pegar um pedido que o aplicativo desfez.
  const pedido =
    conhecido ?? (await garantirPedido(p, evento.orderId, "CANCELADO_APP"));
  await db.$transaction(async (tx) => {
    await conferirConcessaoOd(tx, p);
    if (evento.tipo === "CONCLUDED")
      await tx.openDeliveryPedido.updateMany({
        where: { ...escopoDoPedido(pedido.id), estado: "ACEITO" },
        data: { estado: "CONCLUIDO", cancelamentoPedido: false },
      });
    else if (evento.tipo === "CANCELLED")
      // A venda continua ligada: é a equipe quem decide cancelá-la no PDV.
      await tx.openDeliveryPedido.updateMany({
        where: escopoDoPedido(pedido.id),
        data: { estado: "CANCELADO_APP", cancelamentoPedido: false },
      });
    else if (
      (!pedido.vendaId && pedido.estado !== "ACEITO") ||
      pedido.estado === "CANCELADO_APP"
    ) {
      // Pedido de cancelamento sem venda: ninguém precisa decidir.
      await tx.openDeliveryPedido.updateMany({
        where: escopoDoPedido(pedido.id),
        data: { estado: "CANCELADO_APP", cancelamentoPedido: false },
      });
      await enfileirarOd(
        tx,
        pedido,
        "ACCEPT_CANCELLATION",
        {},
        { reabrir: true },
      );
    } else
      // Já existe venda: a equipe aceita ou nega no painel.
      await tx.openDeliveryPedido.updateMany({
        where: escopoDoPedido(pedido.id),
        data: { cancelamentoPedido: true },
      });
    await tx.openDeliveryEvento.updateMany(concluir("PROCESSADO"));
  });
}

/** Passo 2: até cinco eventos pendentes, do mais antigo para o mais novo. */
export async function processarEventosOd(p: PassagemOd) {
  const eventos = await db.openDeliveryEvento.findMany({
    where: {
      ...daConexao(p),
      estado: "PENDENTE",
      proximaTentativaEm: { lte: new Date() },
    },
    orderBy: [{ ocorridoEm: "asc" }, { recebidoEm: "asc" }, { id: "asc" }],
    take: EVENTOS_POR_PASSAGEM_OD,
  });
  for (const evento of eventos) {
    try {
      await conferirConcessaoOd(db, p);
      await tratarEvento(p, evento);
    } catch (erro) {
      const codigo = codigoDoErroOd(erro);
      if (ERROS_DA_CONEXAO_OD.includes(codigo)) throw erro;
      const tentativas = evento.tentativas + 1;
      // Pedido de outra loja não melhora com o tempo; os demais tentam de novo.
      const desistir =
        codigo === "identidade" || tentativas >= TENTATIVAS_EVENTO_OD;
      await db.openDeliveryEvento.updateMany({
        where: { id: evento.id, ...daConexao(p), estado: "PENDENTE" },
        data: {
          tentativas,
          ultimoErro: codigo,
          estado: desistir ? "FALHOU" : "PENDENTE",
          processadoEm: desistir ? new Date() : null,
          proximaTentativaEm: new Date(
            Date.now() + esperaOd(evento.tentativas),
          ),
        },
      });
      p.avisos.push(codigo);
    }
  }
}
