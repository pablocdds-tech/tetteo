import { origemDoTrafego, type NomeDoEvento } from "@/domain/origem";

/** Registra um evento de navegação. Nunca quebra a página; em modo de prévia não envia. */
export function registrarEvento(
  evento: NomeDoEvento,
  extra: { loja?: string; secao?: string; botao?: string } = {},
) {
  try {
    if (/[?&]previa=/.test(location.search)) return;
    const corpo = JSON.stringify({
      evento,
      ...extra,
      ...origemDoTrafego(location.href, document.referrer),
      dispositivo: /Mobi|Android/i.test(navigator.userAgent)
        ? "mobile"
        : "desktop",
    });
    if (
      !navigator.sendBeacon?.(
        "/api/eventos",
        new Blob([corpo], { type: "application/json" }),
      )
    ) {
      fetch("/api/eventos", {
        method: "POST",
        body: corpo,
        headers: { "Content-Type": "application/json" },
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    /* medir nunca pode quebrar a página */
  }
}
