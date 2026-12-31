import { origemDoTrafego, type NomeDoEvento } from "../../pagina/origem";

/** Lida uma vez: quem chega por um link de parceiro continua sendo dele na visita toda. */
let origem: string | undefined;

/** O toque e de onde a visita veio. A contagem é uma soma por dia, sem dado de quem tocou. */
export function registrarToque(evento: NomeDoEvento, item?: string) {
  try {
    origem ??= origemDoTrafego(location.href, document.referrer).origem;
    navigator.sendBeacon?.(
      "/api/toques",
      new Blob([JSON.stringify({ evento, origem, item })], {
        type: "application/json",
      }),
    );
  } catch {
    /* contar nunca pode quebrar a página */
  }
}
