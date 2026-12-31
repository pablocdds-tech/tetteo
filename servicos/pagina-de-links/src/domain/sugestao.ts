export type Sugestao = { nome: string; texto: string };
export const LIMITES = { nome: 60, texto: 600, nomeMin: 2, textoMin: 5 };

/** Mesma validação na tela e no servidor. Devolve a mensagem de erro ou null. */
export function validarSugestao(
  s: Sugestao,
): { campo: "nome" | "texto"; mensagem: string } | null {
  const fn =
    s.nome.trim().length < LIMITES.nomeMin || s.nome.length > LIMITES.nome;
  const ft =
    s.texto.trim().length < LIMITES.textoMin || s.texto.length > LIMITES.texto;
  if (fn && ft)
    return { campo: "nome", mensagem: "Escreva o seu nome e a sugestão." };
  if (fn) return { campo: "nome", mensagem: "Escreva o seu nome." };
  if (ft) return { campo: "texto", mensagem: "Escreva a sua sugestão." };
  return null;
}
