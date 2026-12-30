"use client";

import { useId, useRef, type ReactNode } from "react";

import { useDialogo } from "./area-de-paineis";
import { Icone } from "./icones";

/**
 * O PAINEL LATERAL DE DETALHE.
 *
 * É um `<dialog>` aberto com `showModal()`, e essa escolha é o componente
 * inteiro. O navegador entrega de graça, e sem bug:
 *
 *   • o foco preso dentro do painel enquanto ele está aberto
 *   • Esc fechando
 *   • o resto da página inerte — o leitor de tela não atravessa o painel
 *   • o foco VOLTANDO para quem abriu, ao fechar
 *
 * Cada um desses itens, escrito à mão, é um punhado de `useEffect` e uma
 * armadilha de foco que quebra no primeiro `<select>`. A versão do navegador
 * já funciona em leitor de tela, em navegação por voz e no celular.
 *
 * O que sobra para nós: o desenho, a rolagem do fundo e a pergunta de saída
 * quando há edição pendente.
 *
 * Dentro de uma `AreaDePaineis` ele cobre só a área, e o resto da página
 * continua em uso.
 */
export function PainelLateral({
  aberto,
  aoFechar,
  titulo,
  apoio,
  children,
  rodape,
  /**
   * Chamado antes de fechar. Devolver `false` mantém o painel aberto — é o que
   * impede o Esc de jogar fora um formulário meio preenchido.
   */
  podeFechar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  apoio?: ReactNode;
  children: ReactNode;
  rodape?: ReactNode;
  podeFechar?: () => boolean;
}) {
  const referencia = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const { naArea, inerte, posicionar } = useDialogo(referencia, aberto);

  function fechar() {
    if (podeFechar && !podeFechar()) return;
    referencia.current?.close();
  }

  return posicionar(
    <dialog
      ref={referencia}
      aria-labelledby={idTitulo}
      inert={inerte}
      // `cancel` é o Esc. Interceptamos para poder recusar a saída.
      onCancel={(evento) => {
        if (evento.target !== evento.currentTarget) return;
        if (podeFechar && !podeFechar()) evento.preventDefault();
      }}
      // `close` cobre todos os caminhos de fechamento, inclusive o Esc que
      // passou pela verificação acima. É aqui que o estado de fora é avisado.
      onClose={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
      // Fora do modal o navegador não trata o Esc.
      onKeyDown={(evento) => {
        if (!naArea || evento.key !== "Escape") return;
        evento.stopPropagation();
        fechar();
      }}
      // Clique no fundo escuro fecha. O alvo só é o próprio `<dialog>` quando
      // o clique caiu fora do conteúdo — por isso a comparação.
      onClick={(evento) => {
        if (evento.target === referencia.current) fechar();
      }}
      className={[
        "bg-surface text-ink m-0 w-full animate-[deslizar-da-direita_250ms_var(--ease)] flex-col p-0 open:flex",
        naArea
          ? "absolute inset-0 z-30 h-full max-h-none max-w-none"
          : "border-line fixed inset-y-0 right-0 left-auto h-dvh max-h-dvh max-w-[460px] border-l shadow-[var(--shadow-flutuante)] backdrop:bg-[rgb(12_15_22/45%)]",
      ].join(" ")}
    >
      <header className="border-line flex flex-none items-start gap-3 border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2
            id={idTitulo}
            className="text-[17px] leading-6 font-semibold tracking-tight"
          >
            {titulo}
          </h2>
          {apoio && (
            <p className="text-ink-3 mt-1 text-sm leading-5">{apoio}</p>
          )}
        </div>

        <button
          type="button"
          onClick={fechar}
          aria-label="Fechar detalhe"
          className="text-ink-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-accent -mt-1 -mr-1 grid size-11 flex-none place-items-center rounded-md transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          <Icone nome="fechar" tamanho={18} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

      {rodape && (
        <footer className="border-line bg-surface-2 flex flex-none flex-wrap items-center justify-end gap-2 border-t px-5 py-3">
          {rodape}
        </footer>
      )}
    </dialog>,
  );
}

/**
 * Um par rótulo/valor dentro do painel.
 *
 * `<dl>` de verdade em volta: a relação entre "Vencimento" e a data é
 * semântica, não visual. Duas `<div>` empilhadas ficam iguais na tela e viram
 * dois textos soltos no leitor de tela.
 */
export function LinhaDeDetalhe({
  rotulo,
  children,
}: {
  rotulo: string;
  children: ReactNode;
}) {
  return (
    <div className="border-line grid grid-cols-[minmax(0,7.5rem)_1fr] gap-3 border-b py-2.5 last:border-b-0">
      <dt className="text-ink-3 text-sm leading-5">{rotulo}</dt>
      <dd className="text-ink text-sm leading-5">{children}</dd>
    </div>
  );
}
