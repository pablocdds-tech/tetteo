/** 256 bits em base64url: o único jeito de abrir o acompanhamento. */
export const CODIGO = /^[A-Za-z0-9_-]{43}$/;

/** Roda no navegador e no servidor. */
export function novoCodigo() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
