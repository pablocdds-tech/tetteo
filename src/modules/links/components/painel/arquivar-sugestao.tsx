"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Botao } from "@/design-system/botao";
import { arquivarSugestaoAcao } from "../../acoes";

export function ArquivarSugestao({
  id,
  arquivada,
}: {
  id: string;
  arquivada: boolean;
}) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [ocupado, iniciar] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <Botao
        peso="secundario"
        tamanho="pequeno"
        carregando={ocupado}
        onClick={() =>
          iniciar(async () => {
            try {
              const r = await arquivarSugestaoAcao(id, !arquivada);
              if ("erros" in r) return setErro(r.erros[0]);
              router.refresh();
            } catch {
              setErro("Não deu para confirmar. Recarregue a página e confira.");
            }
          })
        }
      >
        {arquivada ? "Voltar para novas" : "Arquivar"}
      </Botao>
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
    </div>
  );
}
