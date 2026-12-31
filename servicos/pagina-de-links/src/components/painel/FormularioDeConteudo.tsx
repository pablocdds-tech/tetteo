"use client";

import { useState, type FormEvent, type ReactNode } from "react";

type Props = {
  secao: string;
  /** Identifica o estado que a tela mostrou (revisão no ar e salvamento do rascunho). */
  revisao: string;
  children: ReactNode;
  rotulo?: string;
  /** Para onde enviar. O padrão publica conteúdo; o de imagens usa outra rota. */
  destino?: string;
  secundario?: boolean;
  /** Para onde ir depois de publicar. O padrão é recarregar a mesma tela. */
  depois?: string;
  className?: string;
};

/**
 * Formulário do painel que publica sem sair da tela: se algo for recusado, os
 * erros aparecem e o que a pessoa digitou continua nos campos.
 */
export function FormularioDeConteudo({
  secao,
  revisao,
  children,
  rotulo = "Salvar no rascunho",
  destino = "/api/painel/conteudo",
  secundario,
  depois,
  className,
}: Props) {
  const [erros, setErros] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setErros([]);
    setEnviando(true);
    try {
      const r = await fetch(destino, {
        method: "POST",
        body: new FormData(ev.currentTarget),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErros(
          Array.isArray(j.erros) && j.erros.length
            ? j.erros
            : ["Não foi possível salvar. Tente de novo."],
        );
        return;
      }
      // Recarrega para mostrar o que ficou gravado e pegar a revisão nova.
      const u = new URL(depois ?? location.href, location.href);
      u.searchParams.set("salvo", secao);
      location.assign(u);
    } catch {
      setErros([
        "Não foi possível salvar. Confira a internet e tente de novo.",
      ]);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form
      className={className ?? "painel-form"}
      onSubmit={enviar}
      noValidate
      data-secao={secao}
    >
      <input type="hidden" name="secao" value={secao} />
      <input type="hidden" name="revisao" value={revisao} />
      {children}
      {erros.length > 0 && (
        <ul className="aviso-erro painel-erros" role="alert">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button
        type="submit"
        className={secundario ? "botao secundario" : "botao"}
        disabled={enviando}
      >
        {enviando ? "Salvando..." : rotulo}
      </button>
    </form>
  );
}
