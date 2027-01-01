/**
 * Envia uma operação ao Financeiro e devolve a resposta, ou lança o erro com
 * a mensagem que o servidor deu — para a tela mostrar ao lado do botão.
 */
export async function enviarAoFinanceiro<T = Record<string, unknown>>(
  rota: string,
  corpo: unknown,
): Promise<T> {
  let resposta: Response;
  try {
    resposta = await fetch(`/api/financeiro/${rota}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new Error("Sem conexão. Confira a internet e tente de novo.");
  }
  const json = await resposta.json().catch(() => ({}));
  if (!resposta.ok)
    throw new Error(json.erro ?? "Não foi possível salvar. Tente de novo.");
  return json as T;
}
