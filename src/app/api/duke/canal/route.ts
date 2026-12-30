import { receberCanal } from "./receber";

/**
 * POST /api/duke/canal — o número de WhatsApp do Duke: ligar, parear, pausar
 * e escolher a unidade padrão.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`) e se autentica pelo
 * segredo desta subida, no cabeçalho `x-duke-importacao`. As travas moram em
 * `receber.ts` e em `_costura/porta-interna.ts`.
 */
export async function POST(request: Request) {
  return receberCanal(request);
}
