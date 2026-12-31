/** Junta nomes de classe, ignorando os falsos. Evita depender de espaços dentro de texto. */
export function classes(
  ...partes: (string | false | null | undefined)[]
): string {
  return partes.filter(Boolean).join(" ");
}
