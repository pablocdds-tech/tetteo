/** Aceita só http(s); devolve "" para qualquer outra coisa (javascript:, data:...). */
export function urlSegura(
  v: string | undefined,
  permitirRelativa = false,
): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (permitirRelativa && (s[0] === "#" || (s[0] === "/" && s[1] !== "/")))
    return s;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
  } catch {
    return "";
  }
}

export function linkWhatsapp(
  numero: string | undefined,
  mensagem?: string,
): string {
  const n = String(numero ?? "").replace(/\D/g, "");
  if (n.length < 10) return "";
  const comPais = n.length <= 11 ? `55${n}` : n;
  return `https://wa.me/${comPais}${mensagem ? `?text=${encodeURIComponent(mensagem)}` : ""}`;
}

export const ehExterna = (u: string) => /^https?:/.test(u);
