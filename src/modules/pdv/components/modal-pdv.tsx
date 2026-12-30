"use client";

import { useId, useRef, type ReactNode } from "react";
import { useDialogo } from "@/design-system/area-de-paineis";
import { Icone } from "@/design-system/icones";
import styles from "./secoes-pdv.module.css";

export function ModalPdv({
  aberto,
  titulo,
  aoFechar,
  ocupado = false,
  amplo = false,
  children,
  rodape,
  podeFechar,
}: {
  aberto: boolean;
  titulo: string;
  aoFechar: () => void;
  ocupado?: boolean;
  amplo?: boolean;
  children: ReactNode;
  rodape?: ReactNode;
  podeFechar?: () => boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { naArea, inerte, posicionar } = useDialogo(ref, aberto);
  function fechar() {
    if (!ocupado && (!podeFechar || podeFechar())) ref.current?.close();
  }
  return posicionar(
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={styles.modal}
      data-amplo={amplo || undefined}
      data-na-area={naArea || undefined}
      inert={inerte}
      onKeyDown={(e) => {
        if (!naArea || e.key !== "Escape") return;
        e.stopPropagation();
        fechar();
      }}
      onCancel={(e) => {
        if (ocupado || (podeFechar && !podeFechar())) e.preventDefault();
      }}
      onClose={aoFechar}
    >
      <header>
        <h2 id={id}>{titulo}</h2>
        <button
          type="button"
          aria-label="Fechar janela"
          disabled={ocupado}
          onClick={fechar}
        >
          <Icone nome="fechar" tamanho={20} />
        </button>
      </header>
      <div className={styles.corpoModal}>{children}</div>
      {rodape && <footer>{rodape}</footer>}
    </dialog>,
  );
}
