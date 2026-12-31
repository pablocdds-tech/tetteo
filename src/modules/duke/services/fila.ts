import { randomUUID } from "node:crypto";

import { db } from "@/server/db";

import {
  MAXIMO_DE_FALHAS,
  SILENCIO_PARA_RESPONDER_MS,
} from "../schemas/assunto";
import type { ConteudoDaMensagem } from "../schemas/entrada";

/**
 * A FILA DO DUKE — as mensagens do dono esperando resposta.
 *
 * A rota grava o evento e responde na hora; o modelo e as consultas rodam
 * depois, no trabalhador. A fila é o banco: sobrevive a uma publicação, e a
 * reserva impede que duas réplicas respondam à mesma mensagem.
 *
 * Mensagens seguidas são agrupadas: o lote só sai depois de alguns segundos
 * de silêncio, e leva TODAS as mensagens que estão esperando naquele canal.
 */

/**
 * A escuta dos áudios pode levar 60 segundos e o ciclo, 120; a reserva precisa
 * durar mais do que os dois juntos.
 */
export const RESERVA_DO_LOTE_MS = 240_000;

export type EventoNaFila = {
  id: string;
  canalId: string;
  idExterno: string;
  tipo: string;
  texto: string | null;
  tentativas: number;
  recebidoEm: Date;
};

const CAMPOS = {
  id: true,
  canalId: true,
  idExterno: true,
  tipo: true,
  texto: true,
  tentativas: true,
  recebidoEm: true,
} as const;

const travaDoCanal = (canalId: string) => `duke:fila:${canalId}`;

/**
 * Grava a mensagem recebida. Repetição do mesmo identificador não gera
 * segundo evento. Com `ignorado`, a mensagem fica registrada sem o texto.
 */
export async function registrarEvento(d: {
  canalId: string;
  idExterno: string;
  tipo: ConteudoDaMensagem;
  texto: string | null;
  recebidoEm: Date;
  ignorado?: string;
}): Promise<{ id: string | null; duplicado: boolean }> {
  try {
    const criado = await db.dukeEvento.create({
      data: {
        canalId: d.canalId,
        idExterno: d.idExterno,
        tipo: d.tipo,
        recebidoEm: d.recebidoEm,
        ...(d.ignorado
          ? { situacao: "IGNORADO", motivo: d.ignorado, texto: null }
          : { texto: d.texto }),
      },
      select: { id: true },
    });
    return { id: criado.id, duplicado: false };
  } catch (erro) {
    if ((erro as { code?: string }).code === "P2002") {
      return { id: null, duplicado: true };
    }
    throw erro;
  }
}

/**
 * Reserva o próximo lote: todas as mensagens esperando de UM canal, desde que
 * a última tenha chegado há alguns segundos e nenhuma outra esteja em
 * processamento ali.
 */
export async function reservarLote(d: {
  dono: string;
  agora: Date;
}): Promise<{ canalId: string; eventos: EventoNaFila[] } | null> {
  const esperando = await db.dukeEvento.groupBy({
    by: ["canalId"],
    where: { situacao: "RECEBIDO" },
    _max: { criadoEm: true },
  });
  const limite = d.agora.getTime() - SILENCIO_PARA_RESPONDER_MS;

  for (const canal of esperando) {
    if (!canal._max.criadoEm || canal._max.criadoEm.getTime() > limite)
      continue;

    const marca = `${d.dono}:${randomUUID()}`;
    const eventos = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${travaDoCanal(canal.canalId)}, 0))`;
      const emCurso = await tx.dukeEvento.count({
        where: {
          canalId: canal.canalId,
          situacao: "PROCESSANDO",
          reservadoAte: { gt: d.agora },
        },
      });
      if (emCurso > 0) return [];
      await tx.dukeEvento.updateMany({
        where: { canalId: canal.canalId, situacao: "RECEBIDO" },
        data: {
          situacao: "PROCESSANDO",
          reservadoPor: marca,
          reservadoAte: new Date(d.agora.getTime() + RESERVA_DO_LOTE_MS),
          tentativas: { increment: 1 },
        },
      });
      return tx.dukeEvento.findMany({
        where: { canalId: canal.canalId, reservadoPor: marca },
        orderBy: [{ recebidoEm: "asc" }, { criadoEm: "asc" }],
        select: CAMPOS,
      });
    });
    if (eventos.length > 0) return { canalId: canal.canalId, eventos };
  }
  return null;
}

/**
 * Guarda o que foi ouvido num áudio. O arquivo não é guardado: fica só o
 * texto, e uma nova tentativa do mesmo lote não precisa ouvir de novo.
 */
export async function guardarTranscricao(
  eventoId: string,
  texto: string,
): Promise<void> {
  await db.dukeEvento.updateMany({
    where: { id: eventoId, situacao: "PROCESSANDO" },
    data: { texto },
  });
}

const ids = (eventos: { id: string }[]) => eventos.map((e) => e.id);

/** Encerra o lote: respondido, ignorado (com o motivo) ou falhou. */
export async function concluirLote(
  eventos: { id: string }[],
  d: {
    situacao: "RESPONDIDO" | "IGNORADO" | "FALHOU";
    motivo?: string;
    agora: Date;
  },
): Promise<void> {
  await db.dukeEvento.updateMany({
    where: { id: { in: ids(eventos) }, situacao: "PROCESSANDO" },
    data: {
      situacao: d.situacao,
      motivo: d.motivo ?? null,
      processadoEm: d.agora,
      reservadoPor: null,
      reservadoAte: null,
    },
  });
}

/**
 * Devolve o lote à fila sem contar a tentativa. É o que acontece quando chega
 * mensagem nova no meio da resposta: a resposta antiga não sai, e o lote
 * seguinte leva tudo junto.
 */
export async function devolverLote(eventos: { id: string }[]): Promise<void> {
  await db.dukeEvento.updateMany({
    where: { id: { in: ids(eventos) }, situacao: "PROCESSANDO" },
    data: {
      situacao: "RECEBIDO",
      reservadoPor: null,
      reservadoAte: null,
      tentativas: { decrement: 1 },
    },
  });
}

/**
 * O processamento falhou. Enquanto há tentativa, o lote volta à fila; na
 * terceira falha seguida, desiste — e quem chamou manda o aviso fixo.
 */
export async function falharLote(
  eventos: { id: string; tentativas: number }[],
  agora: Date,
): Promise<{ desistiu: boolean }> {
  const desistiu = eventos.some((e) => e.tentativas >= MAXIMO_DE_FALHAS);
  if (desistiu) {
    await concluirLote(eventos, {
      situacao: "FALHOU",
      motivo: "falhas-seguidas",
      agora,
    });
  } else {
    await db.dukeEvento.updateMany({
      where: { id: { in: ids(eventos) }, situacao: "PROCESSANDO" },
      data: { situacao: "RECEBIDO", reservadoPor: null, reservadoAte: null },
    });
  }
  return { desistiu };
}

/**
 * Reservas vencidas: o processo caiu no meio. O que ainda tem tentativa volta
 * à fila; o resto é encerrado como falha. Devolve os canais que desistiram.
 */
export async function recuperarVencidos(agora: Date): Promise<string[]> {
  const vencidos = await db.dukeEvento.findMany({
    where: { situacao: "PROCESSANDO", reservadoAte: { lte: agora } },
    select: { id: true, canalId: true, tentativas: true },
  });
  if (vencidos.length === 0) return [];
  const perdidos = vencidos.filter((e) => e.tentativas >= MAXIMO_DE_FALHAS);
  const devolvidos = vencidos.filter((e) => e.tentativas < MAXIMO_DE_FALHAS);
  await db.$transaction([
    db.dukeEvento.updateMany({
      where: { id: { in: ids(devolvidos) }, situacao: "PROCESSANDO" },
      data: { situacao: "RECEBIDO", reservadoPor: null, reservadoAte: null },
    }),
    db.dukeEvento.updateMany({
      where: { id: { in: ids(perdidos) }, situacao: "PROCESSANDO" },
      data: {
        situacao: "FALHOU",
        motivo: "reserva-vencida",
        processadoEm: agora,
        reservadoPor: null,
        reservadoAte: null,
      },
    }),
  ]);
  return [...new Set(perdidos.map((e) => e.canalId))];
}

/** Chegou mensagem nova neste canal enquanto o lote era processado? */
export async function chegouMensagemNova(canalId: string): Promise<boolean> {
  return (
    (await db.dukeEvento.count({
      where: { canalId, situacao: "RECEBIDO" },
    })) > 0
  );
}
