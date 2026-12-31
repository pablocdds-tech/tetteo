"use client";

import { useState } from "react";
import { Botao } from "@/design-system/botao";

export function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [feito, setFeito] = useState<"" | "sim" | "nao">("");
  return (
    <>
      <Botao
        type="button"
        peso="secundario"
        tamanho="pequeno"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(texto);
            setFeito("sim");
          } catch {
            setFeito("nao");
          }
        }}
      >
        {rotulo}
      </Botao>
      <span role="status" className="text-ink-3 text-sm">
        {feito === "sim"
          ? "Copiado."
          : feito === "nao"
            ? "Selecione o endereço e copie."
            : ""}
      </span>
    </>
  );
}
