"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Botao } from "@/design-system/botao";
import { Icone } from "@/design-system/icones";

import { salvarEstoqueMaximoAcao } from "../../acoes-dos-cadastros";

/** O campo do estoque máximo, na ficha do insumo. Em branco, tira. */
export function EstoqueMaximo({
  insumoId,
  atual,
  unidade,
}: {
  insumoId: string;
  /** Como aparece no campo: "12,5" ou "". */
  atual: string;
  unidade: string;
}) {
  const router = useRouter();
  const id = useId();
  const [valor, setValor] = useState(atual);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    setSalvo(false);
    try {
      const resposta = await salvarEstoqueMaximoAcao(insumoId, valor);
      if (!resposta.ok) setErro(resposta.erro);
      else {
        setSalvo(true);
        router.refresh();
      }
    } catch {
      setErro("Sem resposta do servidor. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(evento) => {
        evento.preventDefault();
        void salvar();
      }}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <label
        htmlFor={id}
        className="text-ink-2 text-sm leading-5 font-semibold"
      >
        Estoque máximo nesta loja ({unidade})
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <input
          id={id}
          value={valor}
          onChange={(e) => {
            setValor(e.target.value);
            setSalvo(false);
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="sem máximo"
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${id}-erro` : undefined}
          className="border-line-2 bg-surface text-ink placeholder:text-ink-3 focus:border-accent h-11 w-36 rounded-md border px-3 text-base tabular-nums focus:shadow-[0_0_0_3px_var(--accent-sub)] focus:outline-none"
        />
        <Botao
          type="submit"
          peso="secundario"
          carregando={salvando}
          className="h-11"
        >
          Salvar máximo
        </Botao>
        <span role="status" className="text-sm leading-5">
          {salvo && (
            <span className="text-ok inline-flex items-center gap-1.5 font-semibold">
              <Icone nome="check" tamanho={16} /> Salvo
            </span>
          )}
        </span>
      </div>
      {erro && (
        <p
          id={`${id}-erro`}
          role="alert"
          className="text-bad text-sm leading-5"
        >
          {erro}
        </p>
      )}
    </form>
  );
}
