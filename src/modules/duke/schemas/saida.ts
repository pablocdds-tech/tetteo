/**
 * A SAÍDA DO DUKE NO WHATSAPP — o texto como ele chega ao aparelho do dono.
 *
 * O modelo escreve em Markdown por hábito, mesmo quando as instruções pedem
 * texto simples (visto na prova do marco 2). No WhatsApp, `**negrito**`
 * aparece com os asteriscos. Aqui a marcação vira o que o WhatsApp entende,
 * ou some. E a resposta comprida sai em partes, sem cortar palavra.
 *
 * Tudo aqui é função pura.
 */

/** Acima disso a resposta sai em partes (§7.6 do desenho). */
export const LIMITE_DA_PARTE = 3_500;

/** O intervalo entre uma parte e a seguinte, em milissegundos. */
export const INTERVALO_ENTRE_PARTES_MS = 1_000;

export function textoParaWhatsapp(texto: string): string {
  return (
    texto
      .replace(/\r\n?/g, "\n")
      // Bloco de código: fica o conteúdo, sem as cercas.
      .replace(/```[a-zA-Z]*\n?/g, "")
      // Título de Markdown vira linha em negrito do WhatsApp.
      .replace(/^#{1,6}[ \t]+(.+?)[ \t]*#*$/gm, "*$1*")
      // **negrito** e __negrito__ viram *negrito*.
      .replace(/\*\*(\S(?:[^*\n]*\S)?)\*\*/g, "*$1*")
      .replace(/__(\S(?:[^_\n]*\S)?)__/g, "*$1*")
      // [texto](endereço) vira "texto (endereço)".
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, "$1 ($2)")
      // Marcador de lista com asterisco confunde o negrito: vira traço.
      .replace(/^(\s*)\*\s+/gm, "$1- ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}

/**
 * Divide a resposta em partes de até `limite` caracteres. Corta, nesta ordem
 * de preferência: entre parágrafos, entre linhas, entre frases, entre
 * palavras. Só corta no meio de uma palavra quando ela sozinha passa do
 * limite.
 */
export function partesDaResposta(
  texto: string,
  limite: number = LIMITE_DA_PARTE,
): string[] {
  if (!Number.isInteger(limite) || limite < 1) {
    throw new Error("limite da parte inválido");
  }
  const partes: string[] = [];
  let resto = texto.trim();
  while (resto.length > limite) {
    const janela = resto.slice(0, limite + 1);
    let corte = janela.lastIndexOf("\n\n");
    if (corte < limite / 2) corte = janela.lastIndexOf("\n");
    if (corte < limite / 2) {
      const frase = Math.max(
        janela.lastIndexOf(". "),
        janela.lastIndexOf("! "),
        janela.lastIndexOf("? "),
      );
      // O ponto fica com a frase que ele encerra.
      corte = frase >= 0 ? frase + 1 : -1;
    }
    if (corte < limite / 2) corte = janela.lastIndexOf(" ");
    if (corte < 1) corte = limite;
    partes.push(resto.slice(0, corte).trim());
    resto = resto.slice(corte).trim();
  }
  if (resto) partes.push(resto);
  return partes;
}
