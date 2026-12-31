"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Botao } from "@/design-system/botao";
import type { RespostaLinks } from "../../services/acao";

/** Um formulário curto: faz, mostra o que deu errado e atualiza a tela. */
export function AcaoRapida({
  acao,
  campos = {},
  rotulo,
  peso = "secundario",
  tamanho = "pequeno",
  className = "",
  children,
}: {
  /** Quando devolve texto, ele aparece ao lado do botão. */
  acao: (formulario: FormData) => Promise<RespostaLinks<string | void>>;
  campos?: Record<string, string>;
  rotulo: string;
  peso?: "primario" | "secundario" | "fantasma" | "destrutivo";
  tamanho?: "pequeno" | "medio";
  className?: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, iniciar] = useTransition();
  const enviar = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dados = new FormData(ev.currentTarget);
    iniciar(async () => {
      setErro("");
      setAviso("");
      try {
        const r = await acao(dados);
        if ("erros" in r) setErro(r.erros.join(" "));
        else if (r.valor) setAviso(r.valor);
        router.refresh();
      } catch {
        setErro("Não deu para confirmar. Recarregue a página e confira.");
      }
    });
  };
  return (
    <form onSubmit={enviar} noValidate className={className}>
      {Object.entries(campos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <Botao type="submit" peso={peso} tamanho={tamanho} carregando={ocupado}>
        {rotulo}
      </Botao>
      {aviso && (
        <p role="status" className="text-ok text-sm">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
    </form>
  );
}
