"use client";

import { useEffect } from "react";

/** Quem chega por um link como #vitrine encontra a parte já aberta. */
export function AbrirPelaAncora() {
  useEffect(() => {
    const abrir = () => {
      const parte = document.getElementById(location.hash.slice(1));
      if (!(parte instanceof HTMLDetailsElement)) return;
      parte.open = true;
      parte.scrollIntoView({ block: "start" });
    };
    abrir();
    addEventListener("hashchange", abrir);
    return () => removeEventListener("hashchange", abrir);
  }, []);
  return null;
}
