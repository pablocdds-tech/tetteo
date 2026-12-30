import { receberImportacao } from "./receber";

/**
 * POST /api/duke/conexao/importar — a credencial do ChatGPT do dono chegando
 * ao servidor.
 *
 * Máquina, não gente: fica fora do login (`proxy.ts`) e se autentica pelo
 * segredo de importação desta subida, no cabeçalho `x-duke-importacao`. As
 * travas moram em `receber.ts`.
 */
export async function POST(request: Request) {
  return receberImportacao(request);
}
