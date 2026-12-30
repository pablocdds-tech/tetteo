import { FalhaDoMotor } from "../../agente/tipos";
import { RECURSO } from "./constantes";
import { falhaDe, falhaPor } from "./erros";

/**
 * OS MODELOS DA CONTA.
 *
 * Nenhum nome de modelo é escrito no código: a lista vem da conta que entrou,
 * e o dono escolhe. A tela mostra `nome`; a chamada usa `slug`.
 */

export type ModeloDisponivel = { slug: string; nome: string };

export async function listarModelos(
  tokenDeAcesso: string,
  buscar: typeof fetch = fetch,
): Promise<ModeloDisponivel[]> {
  let resposta: Response;
  try {
    resposta = await buscar(`${RECURSO}/models`, {
      headers: { authorization: `Bearer ${tokenDeAcesso}` },
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
  } catch (erro) {
    throw falhaDe(erro);
  }

  const corpo = (await resposta.json().catch(() => null)) as {
    models?: unknown;
    error?: { code?: unknown };
  } | null;

  if (!resposta.ok) {
    const codigo =
      typeof corpo?.error?.code === "string" ? corpo.error.code : null;
    throw falhaPor(resposta.status, codigo);
  }
  if (!Array.isArray(corpo?.models)) {
    throw new FalhaDoMotor("defeito", "lista_de_modelos_inesperada");
  }

  return (corpo.models as Record<string, unknown>[])
    .filter(
      (m) =>
        m.visibility === "list" &&
        typeof m.slug === "string" &&
        typeof m.display_name === "string",
    )
    .map((m) => ({ slug: m.slug as string, nome: m.display_name as string }));
}
