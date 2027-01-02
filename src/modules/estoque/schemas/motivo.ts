/**
 * O PORQUÊ ESCRITO.
 *
 * Justificar uma diferença, corrigir um número e aprovar a própria contagem
 * pedem a mesma coisa: umas poucas palavras de quem decidiu. A regra é uma só
 * para a tela (que prende o botão) e para o servidor (que recusa).
 */
export const MINIMO_DO_MOTIVO = 5;
export const LIMITE_DO_MOTIVO = 400;

export const motivoBasta = (texto: string) =>
  texto.trim().length >= MINIMO_DO_MOTIVO;

/** Devolve o texto limpo, ou recusa dizendo o que falta. */
export function exigirMotivo(texto: string, oQue: string) {
  if (!motivoBasta(texto)) {
    throw new Error(`Escreva ${oQue} — umas poucas palavras bastam.`);
  }
  const limpo = texto.trim();
  if (limpo.length > LIMITE_DO_MOTIVO) {
    throw new Error(`O texto passa de ${LIMITE_DO_MOTIVO} letras.`);
  }
  return limpo;
}

/**
 * Esta pessoa contou o que está para ser aprovado?
 *
 * Vale quem ENVIOU e vale quem contou UM item que seja: o gerente que reconta
 * três itens e aprova também está conferindo a própria conta.
 */
export function contouAContagem(
  usuarioId: string,
  contagem: {
    enviadaPorId: string | null;
    itens: { contadoPorId: string | null }[];
  },
) {
  return (
    contagem.enviadaPorId === usuarioId ||
    contagem.itens.some((i) => i.contadoPorId === usuarioId)
  );
}
