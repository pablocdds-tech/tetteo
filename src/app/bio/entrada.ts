import { criarFreio } from "@/server/freio-por-endereco";

/** Na rede do celular, muitos clientes dividem o mesmo endereço: limites folgados. */
export const passouDoLimite = criarFreio({
  sugerir: { maximo: 10, janelaMs: 10 * 60_000 },
  tocar: { maximo: 300, janelaMs: 60_000 },
  medir: { maximo: 300, janelaMs: 60_000 },
});

const LIMITE = 8 * 1024;

/** O corpo JSON de um envio feito pela própria página, ou o motivo da recusa. */
export async function lerEnvio(
  request: Request,
): Promise<{ corpo: Record<string, unknown> } | { status: 400 | 403 | 413 }> {
  try {
    if (
      new URL(request.headers.get("origin") ?? "").host !==
        request.headers.get("host") ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      return { status: 403 };
  } catch {
    return { status: 403 };
  }
  const texto = await request.text();
  if (Buffer.byteLength(texto) > LIMITE) return { status: 413 };
  try {
    const corpo: unknown = JSON.parse(texto);
    if (corpo && typeof corpo === "object" && !Array.isArray(corpo))
      return { corpo: corpo as Record<string, unknown> };
  } catch {
    /* cai na recusa abaixo */
  }
  return { status: 400 };
}
