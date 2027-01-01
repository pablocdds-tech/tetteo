"use client";

import { useId, useState } from "react";
import { Botao } from "@/design-system/botao";

/** Um valor para a pessoa copiar e colar no aplicativo, com o botão ao lado. */
export function ValorParaCopiar({
  rotulo,
  valor,
  ajuda,
}: {
  rotulo: string;
  valor: string;
  ajuda?: string;
}) {
  const id = useId();
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-ink-2 text-sm font-semibold">
        {rotulo}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          type="text"
          readOnly
          value={valor}
          onFocus={(e) => e.currentTarget.select()}
          aria-describedby={ajuda ? `${id}-ajuda` : undefined}
          className="border-line-2 bg-surface-2 h-10 min-w-0 flex-1 basis-56 rounded-md border border-dashed px-3 font-mono text-xs"
        />
        <Botao
          type="button"
          peso="secundario"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(valor);
              setCopiado(true);
              setTimeout(() => setCopiado(false), 2500);
            } catch {
              setCopiado(false);
            }
          }}
        >
          <span aria-live="polite">{copiado ? "Copiado" : "Copiar"}</span>
        </Botao>
      </div>
      {ajuda && (
        <span id={`${id}-ajuda`} className="text-ink-3 text-sm">
          {ajuda}
        </span>
      )}
    </div>
  );
}

/** A chave de leitura recém-criada: aparece uma vez e some ao sair da página. */
export function ChaveGerada({ chave }: { chave: string }) {
  return (
    <div className="border-warn/40 bg-warn-sub space-y-3 rounded-md border p-4">
      <ValorParaCopiar rotulo="Chave de leitura do cardápio" valor={chave} />
      <p className="text-sm">
        <strong>Copie agora.</strong> Esta chave não será mostrada de novo. Se
        perder, gere uma nova em “Gerar nova chave de leitura”.
      </p>
    </div>
  );
}
