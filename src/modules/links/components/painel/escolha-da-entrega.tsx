"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { escolherEntregaAcao } from "../../acoes";
import {
  escreverFaixa,
  ROTULO_NIVEL,
  type Entrega,
  type Nivel,
} from "../../pagina/entrega";

const OPCOES: { nivel: Nivel | "pausada"; ponto: string }[] = [
  { nivel: "ultraRapida", ponto: "bg-ok" },
  { nivel: "rapida", ponto: "bg-warn" },
  { nivel: "longa", ponto: "bg-bad" },
  { nivel: "pausada", ponto: "bg-ink-3" },
];

/** Botões grandes, para tocar no meio do movimento. Um toque e o cliente vê. */
export function EscolhaDaEntrega({
  faixas,
  atual,
}: {
  faixas: Entrega["faixas"];
  atual: Nivel | "pausada";
}) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState<Nivel | "pausada" | null>(null);
  const [ocupado, iniciar] = useTransition();
  const escolher = (nivel: Nivel | "pausada") =>
    iniciar(async () => {
      setErro("");
      setIndo(nivel);
      const dados = new FormData();
      dados.set("nivel", nivel);
      try {
        const r = await escolherEntregaAcao(dados);
        if ("erros" in r) setErro(r.erros[0]);
        else router.refresh();
      } catch {
        setErro("Não deu para confirmar. Recarregue a página e confira.");
      }
    });
  return (
    <div>
      <div
        role="group"
        aria-label="Como está a entrega agora"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {OPCOES.map(({ nivel, ponto }) => {
          const marcado = (ocupado ? indo : atual) === nivel;
          return (
            <button
              key={nivel}
              type="button"
              aria-pressed={marcado}
              disabled={ocupado}
              onClick={() => escolher(nivel)}
              className={[
                "flex min-h-24 flex-col items-start justify-between rounded-lg border-2 p-4 text-left",
                "transition-[border-color,background-color] duration-150",
                "focus-visible:outline-accent focus-visible:outline-2 focus-visible:outline-offset-3",
                marcado
                  ? "border-accent bg-accent-sub"
                  : "border-line bg-surface hover:border-line-2",
              ].join(" ")}
            >
              <span className="flex items-center gap-2 text-base font-semibold">
                <span
                  aria-hidden
                  className={["size-2.5 rounded-full", ponto].join(" ")}
                />
                {ROTULO_NIVEL[nivel]}
              </span>
              <span className="text-ink-2 text-sm">
                {nivel === "pausada"
                  ? "Avisa que não há entrega"
                  : escreverFaixa(faixas[nivel])}
              </span>
            </button>
          );
        })}
      </div>
      {erro && (
        <p role="alert" className="text-bad mt-3 text-sm">
          {erro}
        </p>
      )}
    </div>
  );
}
