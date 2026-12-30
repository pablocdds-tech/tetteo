"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

/**
 * UMA PARTE DA TELA QUE GUARDA OS PRÓPRIOS PAINÉIS.
 *
 * O normal é o painel ser modal: cobre a página e deixa o resto inerte. Isso
 * atrapalha quando duas tarefas dividem a tela e a pessoa precisa LER uma para
 * preencher a outra. Dentro desta área, o painel cobre só a área; o resto da
 * página continua à vista, rolando e aceitando clique.
 *
 * O que o navegador fazia no modal, aqui é nosso, e fica todo neste arquivo:
 *
 *   • o que está atrás do painel, dentro da área, fica inerte
 *   • com um painel sobre outro, só o de cima responde
 *   • Esc fecha
 *   • ao fechar, o foco volta para quem abriu
 */
type Area = {
  alvo: HTMLElement | null;
  /** Os painéis abertos; o último está por cima. */
  pilha: string[];
  empilhar: (id: string, painel: HTMLElement | null) => () => void;
};
const Contexto = createContext<Area | null>(null);

export function AreaDePaineis({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const [alvo, setAlvo] = useState<HTMLElement | null>(null);
  const [pilha, setPilha] = useState<string[]>([]);
  const origens = useRef(new Map<string, HTMLElement>());

  const empilhar = useCallback((id: string, painel: HTMLElement | null) => {
    const ativo = document.activeElement;
    if (ativo instanceof HTMLElement && !painel?.contains(ativo))
      origens.current.set(id, ativo);
    setPilha((atual) => [...atual, id]);
    return () => setPilha((atual) => atual.filter((item) => item !== id));
  }, []);

  // Só depois de a pilha mudar na tela: enquanto está inerte, quem abriu o
  // painel não aceita foco.
  useEffect(() => {
    for (const [id, origem] of origens.current) {
      if (pilha.includes(id)) continue;
      origens.current.delete(id);
      if (origem.isConnected) origem.focus({ preventScroll: true });
    }
  }, [pilha]);

  const area = useMemo(
    () => ({ alvo, pilha, empilhar }),
    [alvo, pilha, empilhar],
  );
  return (
    <Contexto value={area}>
      <div className="relative h-full min-h-0">
        <div className={className} inert={pilha.length > 0}>
          {children}
        </div>
        <div ref={setAlvo} />
      </div>
    </Contexto>
  );
}

/**
 * Abre e fecha um `<dialog>` conforme `aberto`: modal na página, ou dentro da
 * área quando existe uma em volta.
 */
export function useDialogo(
  referencia: RefObject<HTMLDialogElement | null>,
  aberto: boolean,
) {
  const id = useId();
  const area = useContext(Contexto);
  const naArea = area !== null;
  const alvo = area?.alvo ?? null;
  const empilhar = area?.empilhar;

  useEffect(() => {
    if (!aberto || !empilhar) return;
    return empilhar(id, referencia.current);
  }, [aberto, empilhar, id, referencia]);

  // Abrir e fechar seguem o estado de fora, não o contrário.
  useEffect(() => {
    const dialogo = referencia.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) {
      if (naArea) dialogo.show();
      else dialogo.showModal();
      dialogo.querySelector<HTMLElement>("[data-foco-inicial]")?.focus();
    }
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto, naArea, alvo, referencia]);

  // Enquanto o modal está aberto, o fundo não rola. Sem isso, rolar dentro do
  // painel no celular arrasta a página atrás dele e a pessoa perde o lugar.
  useEffect(() => {
    if (!aberto || naArea) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, [aberto, naArea]);

  return {
    naArea,
    // Só quem já está na pilha: um painel que nasce inerte não recebe o foco.
    inerte: !!area?.pilha.includes(id) && area.pilha.at(-1) !== id,
    /** Desenha o painel no lugar certo: aqui mesmo, ou por cima da área. */
    posicionar: (painel: ReactNode) =>
      naArea ? alvo && createPortal(painel, alvo) : painel,
  };
}
