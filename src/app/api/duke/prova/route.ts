import { receberProva } from "./receber";

/**
 * POST /api/duke/prova — uma pergunta do dono ao Duke, feita do computador
 * dele, para provar o ciclo e as ferramentas com o modelo de verdade.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`) e se autentica pelo
 * segredo desta subida, no cabeçalho `x-duke-importacao`. As travas moram em
 * `receber.ts` e em `_costura/porta-interna.ts`.
 */
export async function POST(request: Request) {
  return receberProva(request);
}
