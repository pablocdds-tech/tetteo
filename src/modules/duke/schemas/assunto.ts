/**
 * O ASSUNTO — quando a conversa com o modelo recomeça (§7.7 do desenho).
 *
 * O que vai ao modelo é a conversa atual. Ela recomeça depois de 3 horas de
 * silêncio ou quando o dono escreve "novo assunto". O histórico inteiro
 * continua guardado no Tetteo.
 */

export const SILENCIO_DO_ASSUNTO_MS = 3 * 60 * 60_000;

/** Mensagens seguidas são agrupadas: o Duke espera este silêncio para responder. */
export const SILENCIO_PARA_RESPONDER_MS = 4_000;

/** Mensagens processadas por hora. Passando disso, um aviso e silêncio. */
export const TETO_POR_HORA = 30;

/** Falhas seguidas no mesmo evento antes de desistir com um aviso fixo. */
export const MAXIMO_DE_FALHAS = 3;

const simplificar = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Só a mensagem que é o pedido, e nada mais. "Novo assunto: vendas" não é. */
export function pedeNovoAssunto(texto: string): boolean {
  return simplificar(texto) === "novo assunto";
}

export function assuntoVenceu(ultimaMensagemEm: Date, agora: Date): boolean {
  return agora.getTime() - ultimaMensagemEm.getTime() > SILENCIO_DO_ASSUNTO_MS;
}

/** Várias mensagens seguidas viram uma pergunta só, uma por linha. */
export function juntarMensagens(textos: string[]): string {
  return textos
    .map((texto) => texto.trim())
    .filter(Boolean)
    .join("\n");
}
