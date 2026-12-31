import type { NomeDoEvento } from "../../pagina/origem";

/** Só o nome do toque: a contagem é uma soma por dia, sem dado de quem tocou. */
export function registrarToque(evento: NomeDoEvento) {
  try {
    navigator.sendBeacon?.(
      "/api/toques",
      new Blob([JSON.stringify({ evento })], { type: "application/json" }),
    );
  } catch {
    /* contar nunca pode quebrar a página */
  }
}
