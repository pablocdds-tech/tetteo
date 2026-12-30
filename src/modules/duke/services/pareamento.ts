import { db } from "@/server/db";
import { assinarNoCofre } from "@/server/ia/chatgpt-plano/cofre";

import {
  assinaturasIguais,
  MAXIMO_DE_TENTATIVAS,
  novoCodigo,
  VALIDADE_DO_CODIGO_MS,
} from "../schemas/pareamento";

/**
 * O PAREAMENTO — o aparelho que fala com o Duke.
 *
 * Há um pareamento ativo por canal. O dono pede um código; quando a mensagem
 * com o código certo chega, o telefone que o WhatsApp atestou vira o aparelho
 * do Duke e o pareamento anterior é revogado.
 *
 * No banco fica só a assinatura do código, feita com a chave do cofre.
 */

const assinar = (canalId: string, codigo: string) =>
  assinarNoCofre(`duke:pareamento:${canalId}`, codigo);

const travar = (canalId: string) => `duke:pareamento:${canalId}`;

export type AparelhoPareado = { telefone: string; contato: string | null };

export async function aparelhoPareado(
  canalId: string,
): Promise<AparelhoPareado | null> {
  const ativo = await db.dukePareamento.findFirst({
    where: { canalId, revogadoEm: null, confirmadoEm: { not: null } },
    orderBy: { confirmadoEm: "desc" },
    select: { telefone: true, contato: true },
  });
  return ativo?.telefone
    ? { telefone: ativo.telefone, contato: ativo.contato }
    : null;
}

/**
 * Gera um código novo. O código anterior ainda não usado deixa de valer; o
 * aparelho já pareado continua valendo até o código novo ser confirmado.
 */
export async function gerarCodigoDePareamento(
  canalId: string,
  agora: Date = new Date(),
  sortear?: (minimo: number, maximo: number) => number,
): Promise<{ codigo: string; validoAte: Date }> {
  const codigo = novoCodigo(sortear);
  const validoAte = new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${travar(canalId)}, 0))`;
    await tx.dukePareamento.deleteMany({
      where: { canalId, confirmadoEm: null },
    });
    await tx.dukePareamento.create({
      data: {
        canalId,
        codigoAssinado: assinar(canalId, codigo),
        codigoValidoAte: validoAte,
      },
    });
  });
  return { codigo, validoAte };
}

/** Há um código esperando ser usado? É o que deixa um desconhecido tentar. */
export async function haCodigoPendente(
  canalId: string,
  agora: Date,
): Promise<boolean> {
  return (
    (await db.dukePareamento.count({
      where: {
        canalId,
        confirmadoEm: null,
        codigoAssinado: { not: null },
        codigoValidoAte: { gt: agora },
      },
    })) > 0
  );
}

export type TentativaDePareamento = "pareado" | "errado" | "sem-codigo";

/**
 * Confere o código que chegou numa mensagem. Certo, o remetente vira o
 * aparelho do Duke. Errado, conta uma tentativa; na quinta, o código morre.
 */
export async function tentarParear(d: {
  canalId: string;
  codigo: string;
  telefone: string;
  contato: string;
  agora: Date;
}): Promise<TentativaDePareamento> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${travar(d.canalId)}, 0))`;
    const pendente = await tx.dukePareamento.findFirst({
      where: {
        canalId: d.canalId,
        confirmadoEm: null,
        codigoAssinado: { not: null },
        codigoValidoAte: { gt: d.agora },
      },
      select: { id: true, codigoAssinado: true, tentativas: true },
    });
    if (!pendente?.codigoAssinado) return "sem-codigo";

    if (
      !assinaturasIguais(pendente.codigoAssinado, assinar(d.canalId, d.codigo))
    ) {
      const tentativas = pendente.tentativas + 1;
      await tx.dukePareamento.update({
        where: { id: pendente.id },
        data: {
          tentativas,
          ...(tentativas >= MAXIMO_DE_TENTATIVAS
            ? { codigoAssinado: null, codigoValidoAte: null }
            : {}),
        },
      });
      return "errado";
    }

    await tx.dukePareamento.updateMany({
      where: {
        canalId: d.canalId,
        revogadoEm: null,
        confirmadoEm: { not: null },
      },
      data: { revogadoEm: d.agora },
    });
    await tx.dukePareamento.update({
      where: { id: pendente.id },
      data: {
        telefone: d.telefone,
        contato: d.contato,
        confirmadoEm: d.agora,
        // Uso único: o código some assim que é usado.
        codigoAssinado: null,
        codigoValidoAte: null,
      },
    });
    return "pareado";
  });
}

/** Revoga o aparelho pareado. Sem aparelho, o Duke não lê nem responde. */
export async function revogarPareamento(
  canalId: string,
  agora: Date = new Date(),
): Promise<number> {
  const { count } = await db.dukePareamento.updateMany({
    where: { canalId, revogadoEm: null, confirmadoEm: { not: null } },
    data: { revogadoEm: agora },
  });
  return count;
}
