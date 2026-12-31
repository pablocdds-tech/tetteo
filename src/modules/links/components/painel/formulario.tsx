"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Botao } from "@/design-system/botao";
import { editarPaginaAcao } from "../../acoes";

/**
 * Um formulário do editor. Se algo for recusado, os motivos aparecem e o que a
 * pessoa digitou continua nos campos.
 */
export function Formulario({
  secao,
  ficha,
  children,
  rotulo = "Salvar no rascunho",
  peso = "secundario",
  feito = "Salvo no rascunho. Ainda não está no ar.",
  depois,
  emLinha = false,
}: {
  secao: string;
  /** O estado que a tela mostrou; se mudou no servidor, o salvamento é recusado. */
  ficha: string;
  children?: ReactNode;
  rotulo?: ReactNode;
  peso?: "primario" | "secundario" | "fantasma" | "destrutivo";
  feito?: string;
  /** Para onde ir quando a tela atual deixa de existir. */
  depois?: string;
  emLinha?: boolean;
}) {
  const router = useRouter();
  const [erros, setErros] = useState<string[]>([]);
  const [pronto, setPronto] = useState(false);
  const [ocupado, iniciar] = useTransition();

  const enviar = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const dados = new FormData(ev.currentTarget);
    iniciar(async () => {
      setErros([]);
      setPronto(false);
      try {
        const r = await editarPaginaAcao(dados);
        if ("erros" in r) return setErros(r.erros);
        setPronto(true);
        if (depois) router.push(depois);
        else router.refresh();
      } catch {
        setErros([
          "Não deu para confirmar. Confira a internet, recarregue a página e veja se foi salvo.",
        ]);
      }
    });
  };

  return (
    <form
      onSubmit={enviar}
      noValidate
      className={emLinha ? "flex-none" : "flex flex-col gap-4"}
    >
      <input type="hidden" name="secao" value={secao} />
      <input type="hidden" name="ficha" value={ficha} />
      {children}
      {erros.length > 0 && (
        <ul
          role="alert"
          className="bg-bad-sub text-bad space-y-1 rounded-md px-3 py-2 text-sm"
        >
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Botao type="submit" peso={peso} carregando={ocupado}>
          {rotulo}
        </Botao>
        {!emLinha && (
          <span role="status" className="text-ok text-sm">
            {pronto && !ocupado ? feito : ""}
          </span>
        )}
      </div>
    </form>
  );
}
