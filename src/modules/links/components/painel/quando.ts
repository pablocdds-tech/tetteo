/** Data e hora curtas, no relógio da loja. */
export const quando = (d: Date | string | null) =>
  d
    ? new Date(d).toLocaleString("pt-BR", {
        timeZone: "America/Fortaleza",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "";
