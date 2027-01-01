"use client";

import { useId, useRef } from "react";

import { Botao } from "@/design-system/botao";

import { cancelarContagemAcao } from "../../acoes";

/**
 * Cancelar uma contagem pede confirmação.
 *
 * Antes era um botão pequeno logo abaixo do título, que cancelava no primeiro
 * toque — a um dedo de distância de quem só queria rolar a tela. Cancelar
 * descarta o trabalho de quem contou e, numa contagem aprovada, tira uma base
 * do CMV: merece a mesma pausa de qualquer ação sem volta.
 */
export function CancelarContagem({
  contagemId,
  aprovada,
}: {
  contagemId: string;
  /** Já aplicada ao estoque: o aviso é outro, e mais sério. */
  aprovada: boolean;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <Botao
        type="button"
        peso="fantasma"
        className="h-11"
        onClick={() => dialogo.current?.showModal()}
      >
        {aprovada ? "Descartar contagem" : "Cancelar contagem"}
      </Botao>

      <dialog
        ref={dialogo}
        aria-labelledby={id}
        className="bg-surface text-ink border-line m-auto w-[min(calc(100%-2rem),28rem)] rounded-2xl border p-0 shadow-[var(--shadow-flutuante)]"
      >
        <div className="p-5">
          <h2
            id={id}
            className="text-[18px] leading-6 font-semibold tracking-tight"
          >
            {aprovada ? "Descartar esta contagem?" : "Cancelar esta contagem?"}
          </h2>
          <p className="text-ink-2 mt-2 text-sm leading-5">
            {aprovada
              ? "Ela deixa de valer como base do CMV. Os ajustes que ela já lançou no estoque continuam em Movimentos — descartar não os desfaz."
              : "O que foi contado até aqui é descartado e a contagem sai da lista. O estoque não muda."}{" "}
            Fica registrado quem cancelou.
          </p>
        </div>
        <form
          action={cancelarContagemAcao}
          className="border-line bg-surface-2 flex flex-wrap justify-end gap-2 border-t px-5 py-3"
        >
          <input type="hidden" name="contagemId" value={contagemId} />
          <Botao
            type="button"
            peso="secundario"
            className="h-11"
            onClick={() => dialogo.current?.close()}
          >
            Voltar
          </Botao>
          <Botao type="submit" peso="destrutivo" className="h-11">
            {aprovada ? "Descartar" : "Cancelar contagem"}
          </Botao>
        </form>
      </dialog>
    </>
  );
}
