/**
 * O endereço público do Tetteo, sem barra no fim.
 *
 * Vale `APP_URL`, que é o que o servidor publica. Só sem ela (desenvolvimento)
 * o endereço sai do pedido que chegou.
 */
export function origemPublicaOd(
  pedido?: { url?: string; headers: Pick<Headers, "get"> } | null,
): string | null {
  const configurada = origemDe(process.env.APP_URL);
  if (configurada) return configurada;
  if (!pedido) return null;
  const host =
    pedido.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    pedido.headers.get("host")?.trim();
  if (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
    const protocolo =
      pedido.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (pedido.url ? new URL(pedido.url).protocol.replace(":", "") : "https");
    return origemDe(`${protocolo === "http" ? "http" : "https"}://${host}`);
  }
  return origemDe(pedido.url);
}

function origemDe(valor: string | undefined) {
  if (!valor?.trim()) return null;
  try {
    const url = new URL(valor.trim());
    return ["https:", "http:"].includes(url.protocol) ? url.origin : null;
  } catch {
    return null;
  }
}

/** Os dois endereços que o aplicativo pede, para uma conexão. */
export function enderecosDaConexaoOd(origem: string, conexaoId: string) {
  const base = `${origem}/api/opendelivery/${conexaoId}`;
  return { cardapio: `${base}/v1/merchant`, avisos: `${base}/v1/newEvent` };
}
