"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { EstadoDaLoja } from "../../pagina/horarios";
import { escolherMensagem } from "../../pagina/mascote";
import type { ConfiguracaoDoSite, Loja } from "../../pagina/types";
import { linkWhatsapp, urlSegura } from "../../pagina/url";
import { DesenhoDoMascote, IconeConversa, IconeFone } from "./icones";
import { classes } from "./classes";

type Props = {
  cfg: ConfiguracaoDoSite;
  estados: Record<string, EstadoDaLoja>;
  comBarra: boolean;
  variaveis: Record<string, string | number | undefined>;
  /** Muda a cada loja aberta pelo visitante. */
  lojaAberta: {
    loja: Loja;
    variaveis: Record<string, string | number | undefined>;
    n: number;
  } | null;
  aoAbrir: () => void;
  aoClicar: (alvo: "whatsapp" | "sac", loja?: Loja) => void;
};

export function Mascote({
  cfg,
  estados,
  comBarra,
  variaveis,
  lojaAberta,
  aoAbrir,
  aoClicar,
}: Props) {
  const [menu, setMenu] = useState(false);
  const [fala, setFala] = useState("");
  const [falando, setFalando] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const historico = useRef<Record<string, number>>({});
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  const menuAberto = useRef(false);
  const fuso = cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza";
  const mensagens = cfg.mascote.mensagens;

  const falar = useCallback(
    (ctx: {
      gatilho: "inicio" | "secao" | "loja_aberta";
      secao?: string;
      lojaId?: string;
      variaveis?: Props["variaveis"];
    }) => {
      if (menuAberto.current) return; // com o menu aberto o mascote não fala
      const agora = new Date();
      const m = escolherMensagem(mensagens, {
        ...ctx,
        agora,
        fuso,
        historico: historico.current,
        variaveis: { ...variaveis, ...ctx.variaveis },
      });
      if (!m) return;
      historico.current[m.id] = agora.getTime();
      setFala(m.texto);
      setFalando(true);
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setFalando(false), m.duracaoMs);
    },
    [mensagens, fuso, variaveis],
  );

  // A primeira fala chega sozinha, 1,5 s depois de a página abrir.
  const falarRef = useRef(falar);
  useEffect(() => {
    falarRef.current = falar;
  }, [falar]);
  useEffect(() => {
    const t = setTimeout(() => falarRef.current({ gatilho: "inicio" }), 1500);
    return () => clearTimeout(t);
  }, []);

  // Uma fala por seção, quando 45% dela aparece na tela.
  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          const secao = (e.target as HTMLElement).dataset.secaoMascote;
          if (e.isIntersecting && secao)
            setTimeout(
              () => falarRef.current({ gatilho: "secao", secao }),
              400,
            );
        }
      },
      { threshold: 0.45 },
    );
    document
      .querySelectorAll("[data-secao-mascote]")
      .forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Abriu uma loja: conta a história dela, uma vez por loja.
  const n = lojaAberta?.n;
  useEffect(() => {
    if (lojaAberta)
      falarRef.current({
        gatilho: "loja_aberta",
        lojaId: lojaAberta.loja.id,
        variaveis: lojaAberta.variaveis,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const alternar = () => {
    const abrir = !menu;
    menuAberto.current = abrir;
    setMenu(abrir);
    setFalando(false);
    if (abrir) aoAbrir();
  };

  // Fecha ao tocar fora ou com Esc (devolve o foco ao botão).
  useEffect(() => {
    if (!menu) return;
    const fechar = () => {
      menuAberto.current = false;
      setMenu(false);
    };
    const fora = (e: MouseEvent) => {
      if (raiz.current && !raiz.current.contains(e.target as Node)) fechar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        fechar();
        botao.current?.focus();
      }
    };
    document.addEventListener("click", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("click", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [menu]);

  const comZap = cfg.lojas
    .map((l) => ({
      l,
      zap: linkWhatsapp(l.canais.whatsapp?.numero, l.canais.whatsapp?.mensagem),
    }))
    .filter((x) => x.zap);
  const sac = urlSegura(cfg.apoio.sac?.link);
  if (!comZap.length && !sac) return null;

  return (
    <div
      ref={raiz}
      className={classes(
        "mascote",
        comBarra && "com-barra",
        falando && "falando",
        menu && "menu",
      )}
      id="mascote"
    >
      <div
        className="mascote-menu"
        id="mascote-menu"
        role="dialog"
        aria-label="Falar com uma loja ou com o SAC"
      >
        {comZap.length > 0 && <p>Fale com a loja pelo WhatsApp</p>}
        {comZap.map(({ l, zap }) => (
          <a
            key={l.id}
            href={zap}
            target="_blank"
            rel="noopener"
            onClick={() => aoClicar("whatsapp", l)}
          >
            <IconeConversa />
            <span>
              <b>{l.nome}</b>
              <small className={estados[l.id]?.aberto ? "ab" : undefined}>
                {estados[l.id]?.texto}
              </small>
            </span>
          </a>
        ))}
        {sac && cfg.apoio.sac && (
          <a
            className="sac"
            href={sac}
            target="_blank"
            rel="noopener"
            onClick={() => aoClicar("sac")}
          >
            <IconeFone />
            <span>
              <b>{cfg.apoio.sac.titulo}</b>
              {cfg.apoio.sac.sub && <small>{cfg.apoio.sac.sub}</small>}
            </span>
          </a>
        )}
      </div>
      <button
        type="button"
        className="mascote-balao"
        aria-live="polite"
        tabIndex={falando ? 0 : -1}
        onClick={alternar}
      >
        {fala}
      </button>
      <button
        ref={botao}
        type="button"
        className="mascote-botao"
        aria-label={`${cfg.mascote.nome}: tirar dúvida com uma loja pelo WhatsApp`}
        aria-expanded={menu}
        aria-controls="mascote-menu"
        onClick={alternar}
      >
        <DesenhoDoMascote />
      </button>
    </div>
  );
}
