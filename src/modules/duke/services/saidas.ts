import { db } from "@/server/db";

import {
  INTERVALO_ENTRE_PARTES_MS,
  partesDaResposta,
  textoParaWhatsapp,
} from "../schemas/saida";

/**
 * AS SAÍDAS DO DUKE — cada envio ao aparelho pareado.
 *
 * O Evolution não aceita chave de idempotência no envio. Por isso a chave
 * mora aqui, e a regra é uma só: envio de resultado incerto NUNCA é repetido
 * às cegas. Ele fica marcado, é conferido no Evolution e, se não for achado,
 * continua marcado para a tela mostrar. Não achar não prova que não saiu.
 */

/** Um envio leva até 15 segundos; a reserva dura mais do que isso. */
export const RESERVA_DO_ENVIO_MS = 60_000;

/** Quantas vezes se tenta um envio que comprovadamente não chegou a sair. */
export const MAXIMO_DE_ENVIOS = 3;

/** Por quanto tempo vale a pena conferir um envio incerto. */
export const JANELA_DA_CONFERENCIA_MS = 30 * 60_000;

const INTERVALO_DA_CONFERENCIA_MS = 60_000;

export type SaidaDoDuke = {
  id: string;
  canalId: string;
  chave: string;
  texto: string;
  tentativas: number;
  criadoEm: Date;
};

const CAMPOS = {
  id: true,
  canalId: true,
  chave: true,
  texto: true,
  tentativas: true,
  criadoEm: true,
} as const;

/**
 * Põe um texto na fila de envio, já no jeito do WhatsApp e dividido em
 * partes. A mesma origem nunca entra duas vezes.
 */
export async function enfileirarSaida(d: {
  canalId: string;
  conversaId?: string | null;
  /** O que originou o envio: é a base da chave de idempotência. */
  origem: string;
  texto: string;
  agora: Date;
}): Promise<number> {
  const partes = partesDaResposta(textoParaWhatsapp(d.texto));
  if (partes.length === 0) return 0;
  const { count } = await db.dukeSaida.createMany({
    data: partes.map((texto, i) => ({
      canalId: d.canalId,
      conversaId: d.conversaId ?? null,
      chave: `${d.origem}:${i + 1}`,
      texto,
      // As partes saem em ordem, com um intervalo entre elas.
      enviarApos: new Date(d.agora.getTime() + i * INTERVALO_ENTRE_PARTES_MS),
      criadoEm: new Date(d.agora.getTime() + i),
    })),
    skipDuplicates: true,
  });
  return count;
}

/**
 * Reserva o próximo envio. Num mesmo canal sai um de cada vez, em ordem: com
 * um envio em curso, o seguinte espera.
 */
export async function reservarSaida(agora: Date): Promise<SaidaDoDuke | null> {
  const prontas = await db.dukeSaida.findMany({
    where: { situacao: "PENDENTE", enviarApos: { lte: agora } },
    orderBy: [{ criadoEm: "asc" }, { chave: "asc" }],
    take: 20,
    select: { id: true, canalId: true },
  });
  const vistos = new Set<string>();
  for (const pronta of prontas) {
    // Só a mais antiga de cada canal é candidata.
    if (vistos.has(pronta.canalId)) continue;
    vistos.add(pronta.canalId);

    const reservada = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:saida:${pronta.canalId}`}, 0))`;
      const emCurso = await tx.dukeSaida.count({
        where: {
          canalId: pronta.canalId,
          situacao: "ENVIANDO",
          reservadoAte: { gt: agora },
        },
      });
      if (emCurso > 0) return null;
      const { count } = await tx.dukeSaida.updateMany({
        where: { id: pronta.id, situacao: "PENDENTE" },
        data: {
          situacao: "ENVIANDO",
          tentativas: { increment: 1 },
          reservadoAte: new Date(agora.getTime() + RESERVA_DO_ENVIO_MS),
        },
      });
      if (count === 0) return null;
      return tx.dukeSaida.findUnique({
        where: { id: pronta.id },
        select: CAMPOS,
      });
    });
    if (reservada) return reservada;
  }
  return null;
}

export type ResultadoDoEnvio =
  | { tipo: "aceito"; idMensagem: string }
  | { tipo: "nao-chegou" | "incerto" | "recusado" };

/**
 * Registra o que o Evolution respondeu.
 *
 *   aceito      enviado
 *   não chegou  volta à fila, com espera; na terceira vez, falhou
 *   incerto     marcado; não se repete
 *   recusado    falhou; repetir o mesmo pedido daria no mesmo
 */
export async function registrarEnvio(
  saida: { id: string; tentativas: number },
  resultado: ResultadoDoEnvio,
  agora: Date,
): Promise<"ENVIADO" | "PENDENTE" | "INCERTO" | "FALHOU"> {
  const livre = { reservadoAte: null };
  if (resultado.tipo === "aceito") {
    await db.dukeSaida.update({
      where: { id: saida.id },
      data: {
        ...livre,
        situacao: "ENVIADO",
        idNoProvedor: resultado.idMensagem,
        enviadoEm: agora,
        erro: null,
      },
    });
    return "ENVIADO";
  }
  if (resultado.tipo === "incerto") {
    await db.dukeSaida.update({
      where: { id: saida.id },
      data: { ...livre, situacao: "INCERTO", erro: "incerto" },
    });
    return "INCERTO";
  }
  if (resultado.tipo === "nao-chegou" && saida.tentativas < MAXIMO_DE_ENVIOS) {
    await db.dukeSaida.update({
      where: { id: saida.id },
      data: {
        ...livre,
        situacao: "PENDENTE",
        erro: "nao-chegou",
        enviarApos: new Date(agora.getTime() + saida.tentativas * 30_000),
      },
    });
    return "PENDENTE";
  }
  await db.dukeSaida.update({
    where: { id: saida.id },
    data: { ...livre, situacao: "FALHOU", erro: resultado.tipo },
  });
  return "FALHOU";
}

/** O processo caiu no meio de um envio: não se sabe se saiu. Vira incerto. */
export async function marcarInterrompidas(agora: Date): Promise<number> {
  const { count } = await db.dukeSaida.updateMany({
    where: { situacao: "ENVIANDO", reservadoAte: { lte: agora } },
    data: { situacao: "INCERTO", erro: "interrompido", reservadoAte: null },
  });
  return count;
}

/** Os envios incertos que ainda vale conferir no Evolution. */
export async function incertasParaConferir(
  agora: Date,
  limite = 5,
): Promise<SaidaDoDuke[]> {
  return db.dukeSaida.findMany({
    where: {
      situacao: "INCERTO",
      criadoEm: { gt: new Date(agora.getTime() - JANELA_DA_CONFERENCIA_MS) },
      OR: [{ reservadoAte: null }, { reservadoAte: { lte: agora } }],
    },
    orderBy: { criadoEm: "asc" },
    take: limite,
    select: CAMPOS,
  });
}

/**
 * O resultado da conferência. Achado no Evolution, o envio saiu. Não achado,
 * continua incerto — e só volta a ser conferido daqui a um minuto.
 */
export async function registrarConferencia(
  saidaId: string,
  achada: { idMensagem: string } | null,
  agora: Date,
): Promise<void> {
  await db.dukeSaida.updateMany({
    where: { id: saidaId, situacao: "INCERTO" },
    data: achada
      ? {
          situacao: "ENVIADO",
          idNoProvedor: achada.idMensagem,
          enviadoEm: agora,
          erro: null,
          reservadoAte: null,
        }
      : {
          reservadoAte: new Date(agora.getTime() + INTERVALO_DA_CONFERENCIA_MS),
        },
  });
}

/** Sem aparelho pareado, o que estava para sair não sai. */
export async function descartarPendentes(
  canalId: string,
  motivo: string,
): Promise<number> {
  const { count } = await db.dukeSaida.updateMany({
    where: { canalId, situacao: { in: ["PENDENTE", "ENVIANDO"] } },
    data: { situacao: "DESCARTADO", erro: motivo, reservadoAte: null },
  });
  return count;
}
