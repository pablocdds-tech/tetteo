"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { EstadoDaLoja } from "../../pagina/horarios";
import type { VisaoDasMetricas } from "../../pagina/metricas";
import type { Loja } from "../../pagina/types";
import { linkWhatsapp, urlSegura } from "../../pagina/url";
import {
  IconeConversa,
  IconeEstrela,
  IconeMapa,
  IconeSacola,
  IconeSeta,
} from "./icones";
import { FaixaAoVivo, QuadroAoVivo } from "./indicadores-ao-vivo";
import { classes } from "./classes";

type Props = {
  loja: Loja;
  estado: EstadoDaLoja;
  visao: VisaoDasMetricas;
  inicialAberta: boolean;
  aoAbrir: (loja: Loja) => void;
  aoClicar: (botao: "pedir" | "mapa" | "whatsapp", loja: Loja) => void;
};

export function CartaoDaLoja({
  loja,
  estado,
  visao,
  inicialAberta,
  aoAbrir,
  aoClicar,
}: Props) {
  // `aberta` vira na hora do clique (seta e aria); `mostrando` segura o conteúdo até a animação de fechar terminar.
  const [aberta, setAberta] = useState(inicialAberta);
  const [mostrando, setMostrando] = useState(inicialAberta);
  const cartao = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation | null>(null);

  const alternar = () => {
    const el = cartao.current;
    const abrindo = !aberta;
    const calmo = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (abrindo) aoAbrir(loja);
    if (!el || calmo || !el.animate) {
      setAberta(abrindo);
      setMostrando(abrindo);
      return;
    }
    anim.current?.cancel();
    const ini = el.offsetHeight;
    flushSync(() => {
      setAberta(abrindo);
      setMostrando(abrindo);
    });
    const fim = el.offsetHeight;
    if (!abrindo) flushSync(() => setMostrando(true));
    el.style.overflow = "hidden";
    const a = el.animate([{ height: `${ini}px` }, { height: `${fim}px` }], {
      duration: abrindo ? 280 : 220,
      easing: "cubic-bezier(.2,.8,.2,1)",
    });
    anim.current = a;
    a.onfinish = () => {
      anim.current = null;
      if (!abrindo) setMostrando(false);
      el.style.overflow = "";
    };
    a.oncancel = () => {
      el.style.overflow = "";
    };
  };

  const foto = urlSegura(loja.foto, true);
  const pedido = urlSegura(loja.canais.pedido?.url);
  const mapa = urlSegura(loja.canais.mapa);
  const zap = linkWhatsapp(
    loja.canais.whatsapp?.numero,
    loja.canais.whatsapp?.mensagem,
  );
  const servicos = loja.servicos.filter((s) => s.trim());
  const [l1, l2] = estado.duasLinhas
    ? ["Delivery abre", estado.texto.replace(/^Delivery abre /, "")]
    : [estado.texto, ""];
  const idPainel = `loja-${loja.id}`;

  return (
    <div
      ref={cartao}
      className={classes("loja", loja.selo && "destaque")}
      data-loja={loja.id}
      data-aberta={mostrando}
    >
      <button
        type="button"
        className="loja-topo"
        aria-expanded={aberta}
        aria-controls={idPainel}
        onClick={alternar}
      >
        {foto && (
          <div className="foto" style={{ backgroundImage: `url("${foto}")` }} />
        )}
        <div className="nome">
          <b>{loja.nome}</b>
          {loja.selo && (
            <span className="selo">
              <IconeEstrela />
              {loja.selo}
            </span>
          )}
          {loja.regiao && <span>{loja.regiao}</span>}
          {!!loja.nota && (
            <span className="nota">
              <IconeEstrela />
              {String(loja.nota).replace(".", ",")}
              {!!loja.avaliacoes && (
                <small>({loja.avaliacoes} no Google)</small>
              )}
            </span>
          )}
        </div>
        <span
          className={classes(
            "status",
            estado.aberto ? "aberto" : "fechado",
            estado.duasLinhas && "duas",
          )}
        >
          {l1}
          {l2 && (
            <>
              <br />
              {l2}
            </>
          )}
        </span>
        <IconeSeta />
        {!mostrando && <FaixaAoVivo visao={visao} />}
      </button>
      <div id={idPainel} hidden={!mostrando}>
        <QuadroAoVivo visao={visao} />
        <div className="acoes">
          {pedido && (
            <a
              className="acao pedir"
              href={pedido}
              target="_blank"
              rel="noopener"
              onClick={() => aoClicar("pedir", loja)}
            >
              <IconeSacola />
              Pedir
            </a>
          )}
          {mapa && (
            <a
              className="acao"
              href={mapa}
              target="_blank"
              rel="noopener"
              onClick={() => aoClicar("mapa", loja)}
            >
              <IconeMapa />
              Como chegar
            </a>
          )}
          {zap && (
            <a
              className="acao"
              href={zap}
              target="_blank"
              rel="noopener"
              onClick={() => aoClicar("whatsapp", loja)}
            >
              <IconeConversa />
              WhatsApp
            </a>
          )}
        </div>
        {servicos.length > 0 && (
          <ul className="servicos" aria-label="O que tem na loja">
            {servicos.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}
        <div className="horas">
          {estado.horasHoje}
          {estado.avisoFechados && (
            <>
              <br />
              {estado.avisoFechados}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
