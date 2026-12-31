"use client";

import { useEffect, useRef, useState } from "react";
import { dataBr } from "../../pagina/avaliacoes";
import type { Avaliacao } from "../../pagina/types";
import { IconeDireita, IconeEsquerda } from "./icones";
import { classes } from "./classes";

function Comentario({
  a,
  loja,
  aoExpandir,
}: {
  a: Avaliacao;
  loja?: string;
  aoExpandir: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [cortado, setCortado] = useState(false);
  const q = useRef<HTMLQuoteElement>(null);
  // "Ler tudo" só aparece no comentário que de fato foi cortado: mede o texto na tela.
  useEffect(() => {
    const medir = () => {
      const el = q.current;
      if (!el || el.closest(".aberto")) return;
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 21;
      setCortado(el.scrollHeight > lh * 5 + 4);
    };
    medir();
    document.fonts?.ready.then(medir);
    addEventListener("resize", medir);
    return () => removeEventListener("resize", medir);
  }, []);
  const data = dataBr(a.data);
  return (
    <article className={classes("coment", aberto && "aberto")}>
      <q ref={q}>{a.texto}</q>
      <button
        type="button"
        className="mais"
        hidden={!cortado}
        onClick={() => {
          if (!aberto) aoExpandir();
          setAberto(!aberto);
        }}
      >
        {aberto ? "Ler menos" : "Ler tudo"}
      </button>
      <p className="quem">
        <b>{a.autor || "Cliente"}</b>
        {loja && ` · ${loja}`}
        {data && <small className="quando">{data}</small>}
      </p>
    </article>
  );
}

export function Avaliacoes({
  titulo,
  sub,
  avaliacoes,
  nomeDaLoja,
  aoExpandir,
}: {
  titulo: string;
  sub?: string;
  avaliacoes: Avaliacao[];
  nomeDaLoja: Record<string, string>;
  aoExpandir: () => void;
}) {
  const trilho = useRef<HTMLDivElement>(null);

  // Arrastar com o mouse; no toque vale a rolagem nativa.
  useEffect(() => {
    const t = trilho.current;
    if (!t) return;
    let descido = false;
    let x0 = 0;
    let s0 = 0;
    const desce = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      descido = true;
      x0 = e.clientX;
      s0 = t.scrollLeft;
    };
    const move = (e: PointerEvent) => {
      if (!descido) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 4) {
        t.classList.add("arrastando");
        t.scrollLeft = s0 - dx;
      }
    };
    const sobe = () => {
      if (!descido) return;
      descido = false;
      setTimeout(() => t.classList.remove("arrastando"), 0);
    };
    t.addEventListener("pointerdown", desce);
    addEventListener("pointermove", move);
    addEventListener("pointerup", sobe);
    return () => {
      t.removeEventListener("pointerdown", desce);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", sobe);
    };
  }, []);

  // As setas dão a volta: no último, a da direita volta ao começo; no primeiro, a da esquerda vai ao fim.
  const rolar = (dir: 1 | -1) => {
    const t = trilho.current;
    if (!t) return;
    const fim = t.scrollWidth - t.clientWidth;
    if (dir > 0 && t.scrollLeft >= fim - 4)
      t.scrollTo({ left: 0, behavior: "smooth" });
    else if (dir < 0 && t.scrollLeft <= 4)
      t.scrollTo({ left: fim, behavior: "smooth" });
    else t.scrollBy({ left: dir * t.clientWidth * 0.75, behavior: "smooth" });
  };

  if (!avaliacoes.length) return null;
  return (
    <section
      className="falam"
      aria-label="Avaliações"
      data-secao-mascote="avaliacoes"
    >
      <h2 className="secao-titulo">{titulo}</h2>
      {sub && <p className="sub">{sub}</p>}
      <div className="rolagem">
        <div className="setas">
          <button type="button" aria-label="Anterior" onClick={() => rolar(-1)}>
            <IconeEsquerda />
          </button>
          <button type="button" aria-label="Próximo" onClick={() => rolar(1)}>
            <IconeDireita />
          </button>
        </div>
        <div
          className="cartoes"
          ref={trilho}
          tabIndex={0}
          role="group"
          aria-label="Comentários de clientes"
        >
          {avaliacoes.map((a) => (
            <Comentario
              key={a.id}
              a={a}
              loja={a.lojaId ? nomeDaLoja[a.lojaId] : undefined}
              aoExpandir={aoExpandir}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
