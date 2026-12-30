import { randomInt, timingSafeEqual } from "node:crypto";

/**
 * O CÓDIGO DE PAREAMENTO — as regras, sem banco.
 *
 * O Duke só existe para um aparelho. Para ligar o aparelho, o dono pede um
 * código de 6 dígitos e o envia do WhatsApp dele para o número do Duke. O
 * texto da mensagem não prova quem é a pessoa; o que prova é o código, dentro
 * da validade, chegando por um canal que o WhatsApp autenticou.
 */

/** O código vale 10 minutos e serve uma vez só. */
export const VALIDADE_DO_CODIGO_MS = 10 * 60_000;

/** Cinco tentativas erradas invalidam o código. */
export const MAXIMO_DE_TENTATIVAS = 5;

export function novoCodigo(
  sortear: (minimo: number, maximo: number) => number = randomInt,
): string {
  return String(sortear(0, 1_000_000)).padStart(6, "0");
}

/**
 * A mensagem é um código? Só quando ela é os 6 dígitos e nada mais — com
 * espaço ou traço no meio tolerado, porque é assim que a pessoa copia.
 * Um número dentro de uma frase não é tentativa de pareamento.
 */
export function codigoNaMensagem(
  texto: string | null | undefined,
): string | null {
  const achado = /^\s*(\d{3})[\s-]?(\d{3})\s*$/.exec(texto ?? "");
  return achado ? `${achado[1]}${achado[2]}` : null;
}

/** Compara duas assinaturas sem revelar, pelo tempo, onde elas diferem. */
export function assinaturasIguais(a: string, b: string): boolean {
  const esquerda = Buffer.from(a);
  const direita = Buffer.from(b);
  return (
    esquerda.length === direita.length && timingSafeEqual(esquerda, direita)
  );
}
