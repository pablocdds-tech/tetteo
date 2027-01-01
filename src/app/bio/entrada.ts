import { criarFreio } from "@/server/freio-por-endereco";

/** Na rede do celular, muitos clientes dividem o mesmo endereço: limites folgados. */
export const passouDoLimite = criarFreio({
  reservar: { maximo: 10, janelaMs: 10 * 60_000 },
  // Freio contra adivinhação de código.
  acompanhar: { maximo: 15, janelaMs: 10 * 60_000 },
  candidatar: { maximo: 5, janelaMs: 60 * 60_000 },
  sugerir: { maximo: 10, janelaMs: 10 * 60_000 },
  avaliacoes: { maximo: 5, janelaMs: 10 * 60_000 },
  tocar: { maximo: 300, janelaMs: 60_000 },
  medir: { maximo: 300, janelaMs: 60_000 },
});

const LIMITE = 8 * 1024;

/** Só a própria página envia: outro site não usa o navegador do cliente para isso. */
export function mesmaOrigem(request: Request) {
  try {
    return (
      new URL(request.headers.get("origin") ?? "").host ===
      request.headers.get("host")
    );
  } catch {
    return false;
  }
}

export const responder = (status: number, corpo: object) =>
  Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } });

/** Falha inesperada: registra só o tipo do erro, nunca o dado de quem enviou. */
export function falhou(onde: string, erro: unknown) {
  console.error(
    `[página de links] falha em ${onde}:`,
    erro instanceof Error ? erro.name : "erro desconhecido",
  );
  return responder(500, {
    mensagem: "Não conseguimos enviar agora. Tente de novo.",
  });
}

/** O corpo JSON de um envio feito pela própria página, ou o motivo da recusa. */
export async function lerEnvio(
  request: Request,
): Promise<{ corpo: Record<string, unknown> } | { status: 400 | 403 | 413 }> {
  if (
    !mesmaOrigem(request) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return { status: 403 };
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
