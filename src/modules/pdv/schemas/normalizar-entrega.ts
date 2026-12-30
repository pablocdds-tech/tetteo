/** Compara nomes de bairro e cidade sem acento, maiúscula ou espaço a mais. */
export function normalizarEntrega(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}
