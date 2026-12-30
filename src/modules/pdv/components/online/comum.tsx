"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import styles from "./cardapio-online.module.css";

export const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
export const linkWhatsapp = (numero: string, texto: string) =>
  `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;

export function Foto({ id, grande }: { id: string; grande?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a foto já sai pequena do servidor; o otimizador não existe neste endereço
    <img
      src={`/foto/${id}`}
      alt=""
      loading="lazy"
      decoding="async"
      className={grande ? styles.fotoGrande : styles.foto}
    />
  );
}

/** Tela por cima da página: inteira no celular, janela no computador. */
export function Folha({
  titulo,
  aoFechar,
  children,
  rodape,
}: {
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
  rodape?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const folha = ref.current;
    folha?.showModal();
    return () => folha?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.folha}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        aoFechar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) aoFechar();
      }}
    >
      <div className={styles.folhaTopo}>
        <button
          type="button"
          className={styles.voltar}
          onClick={aoFechar}
          aria-label="Voltar ao cardápio"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M15 5l-7 7 7 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <h2 id={id}>{titulo}</h2>
      </div>
      <div className={styles.folhaCorpo}>{children}</div>
      {rodape ? <div className={styles.folhaRodape}>{rodape}</div> : null}
    </dialog>
  );
}

export function Quantidade({
  valor,
  maximo,
  minimo = 1,
  nome,
  aoMudar,
}: {
  valor: number;
  maximo: number;
  minimo?: number;
  nome: string;
  aoMudar: (n: number) => void;
}) {
  return (
    <div className={styles.quantidade} role="group" aria-label={nome}>
      <button
        type="button"
        aria-label="Diminuir"
        disabled={valor <= minimo}
        onClick={() => aoMudar(valor - 1)}
      >
        −
      </button>
      <output aria-live="polite">{valor}</output>
      <button
        type="button"
        aria-label="Aumentar"
        disabled={valor >= maximo}
        onClick={() => aoMudar(valor + 1)}
      >
        +
      </button>
    </div>
  );
}

// ---------------------------------------------------- guardado no aparelho

const PREFIXO = "cardapio:";
/** Navegador que bloqueia o armazenamento continua pedindo, sem lembrar. */
const naMemoria = new Map<string, string>();
const ouvintes = new Set<() => void>();
const lerTexto = (chave: string) => {
  try {
    return localStorage.getItem(PREFIXO + chave);
  } catch {
    return naMemoria.get(chave) ?? null;
  }
};
const interpretar = (texto: string | null): unknown => {
  try {
    return texto === null ? null : JSON.parse(texto);
  } catch {
    return null;
  }
};
export const lerGuardado = (chave: string) => interpretar(lerTexto(chave));
export function guardar(chave: string, valor: unknown) {
  const texto = valor === null ? null : JSON.stringify(valor);
  try {
    if (texto === null) localStorage.removeItem(PREFIXO + chave);
    else localStorage.setItem(PREFIXO + chave, texto);
  } catch {
    if (texto === null) naMemoria.delete(chave);
    else naMemoria.set(chave, texto);
  }
  ouvintes.forEach((avisar) => avisar());
}
function ouvir(avisar: () => void) {
  ouvintes.add(avisar);
  window.addEventListener("storage", avisar);
  return () => {
    ouvintes.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}
export function useGuardado(chave: string): unknown {
  const texto = useSyncExternalStore(
    ouvir,
    () => lerTexto(chave),
    () => null,
  );
  return useMemo(() => interpretar(texto), [texto]);
}
