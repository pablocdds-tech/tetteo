import { receberModelo } from "./receber";

/**
 * POST /api/duke/conexao/modelo — ver os modelos da conta do dono e escolher
 * o que o Duke usa.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`) e se autentica pelo
 * segredo desta subida, no cabeçalho `x-duke-importacao`. As travas moram em
 * `receber.ts` e em `_costura/porta-interna.ts`.
 */
export async function POST(request: Request) {
  return receberModelo(request);
}
