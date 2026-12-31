"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  milharBr,
  notaBr,
  notaGeral,
  ordenarAvaliacoes,
} from "@/domain/avaliacoes";
import { estadoDaLoja, type EstadoDaLoja } from "@/domain/horarios";
import {
  destinoDoPedido,
  listar,
  lojaInicial,
  servicosExclusivos,
  whatsappDaPagina,
} from "@/domain/lojas";
import { apresentarMetricas, type MetricasDaLoja } from "@/domain/metricas";
import {
  origemDoTrafego,
  type NomeDoEvento,
  type Origem,
} from "@/domain/origem";
import type { ConfiguracaoDoSite, Loja } from "@/domain/types";
import { Apoio } from "./Apoio";
import { Avaliacoes } from "./Avaliacoes";
import { Cabecalho } from "./Cabecalho";
import { CartaoDaLoja } from "./CartaoDaLoja";
import { Chamada, Heroi } from "./Heroi";
import { Instagram } from "./Instagram";
import { Mascote } from "./Mascote";
import { Sugestao } from "./Sugestao";
import { classes } from "./classes";

type Props = {
  cfg: ConfiguracaoDoSite;
  agoraInicial: string;
  metricasIniciais: Record<string, MetricasDaLoja>;
};

export function PaginaDeLinks({ cfg, agoraInicial, metricasIniciais }: Props) {
  const [agora, setAgora] = useState(() => new Date(agoraInicial));
  const [metricas, setMetricas] = useState(metricasIniciais);
  const [lojaAberta, setLojaAberta] = useState<{
    loja: Loja;
    variaveis: Record<string, string | number | undefined>;
    n: number;
  } | null>(null);
  const origem = useRef<Origem>({ origem: "direto" });
  const previa = useRef(false);
  const lojas = cfg.lojas;

  // Relógio: o servidor manda a hora da primeira pintura; daí em diante vale a do aparelho.
  useEffect(() => {
    const t0 = setTimeout(() => setAgora(new Date()), 0);
    const t = setInterval(() => setAgora(new Date()), 30_000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, []);

  const registrar = useCallback(
    (
      evento: NomeDoEvento,
      extra: { loja?: string; secao?: string; botao?: string } = {},
    ) => {
      if (previa.current) return;
      try {
        const corpo = JSON.stringify({
          evento,
          ...extra,
          ...origem.current,
          dispositivo: /Mobi|Android/i.test(navigator.userAgent)
            ? "mobile"
            : "desktop",
        });
        if (
          !navigator.sendBeacon?.(
            "/api/eventos",
            new Blob([corpo], { type: "application/json" }),
          )
        ) {
          fetch("/api/eventos", {
            method: "POST",
            body: corpo,
            headers: { "Content-Type": "application/json" },
            keepalive: true,
          }).catch(() => {});
        }
      } catch {
        /* medir nunca pode quebrar a página */
      }
    },
    [],
  );

  useEffect(() => {
    origem.current = origemDoTrafego(location.href, document.referrer);
    previa.current = /[?&]previa=/.test(location.search);
    registrar("page_view");
  }, [registrar]);

  // Indicadores: relê no intervalo configurado; aba escondida não busca; falha apaga os números.
  const { fonte, intervaloMs } = cfg.metricas;
  useEffect(() => {
    if (fonte === "nenhuma") return;
    const ler = () => {
      if (document.hidden) return;
      fetch("/api/metricas")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => setMetricas(j?.lojas ?? {}))
        .catch(() => setMetricas({}));
    };
    const t = setInterval(ler, Math.max(5000, intervaloMs || 20_000));
    const visivel = () => {
      if (!document.hidden) ler();
    };
    document.addEventListener("visibilitychange", visivel);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", visivel);
    };
  }, [fonte, intervaloMs]);

  const estados = useMemo(() => {
    const m: Record<string, EstadoDaLoja> = {};
    for (const l of lojas) m[l.id] = estadoDaLoja(l, agora, cfg.diasFechados);
    return m;
  }, [lojas, agora, cfg.diasFechados]);

  // A loja que começa aberta é decidida uma vez, com a hora da primeira pintura.
  const [inicial] = useState(() =>
    lojaInicial(
      lojas.map((l) =>
        estadoDaLoja(l, new Date(agoraInicial), cfg.diasFechados),
      ),
    ),
  );

  const geral = useMemo(() => notaGeral(lojas), [lojas]);
  const avaliacoes = useMemo(
    () => ordenarAvaliacoes(cfg.avaliacoes, lojas),
    [cfg.avaliacoes, lojas],
  );
  const nomeDaLoja = useMemo(
    () => Object.fromEntries(lojas.map((l) => [l.id, l.nome])),
    [lojas],
  );

  const variaveis = useMemo(() => {
    const comAno = lojas
      .filter((l) => l.inauguracao)
      .sort((a, b) => a.inauguracao! - b.inauguracao!);
    return {
      marca: cfg.marca.nome,
      qtd_lojas: lojas.length,
      primeira_loja: comAno[0]?.nome,
      primeiro_ano: comAno[0]?.inauguracao,
      nota: geral ? notaBr(geral.media) : undefined,
      total: geral ? milharBr(geral.total) : undefined,
      total_mil:
        geral && geral.total >= 1000
          ? Math.floor(geral.total / 1000)
          : undefined,
    };
  }, [cfg.marca.nome, lojas, geral]);

  const aoAbrirLoja = useCallback(
    (loja: Loja) => {
      registrar("store_select", { loja: loja.nome, secao: "lojas" });
      const exclusivos = servicosExclusivos(lojas, loja);
      setLojaAberta((a) => ({
        loja,
        n: (a?.n ?? 0) + 1,
        variaveis: {
          loja: loja.nome,
          ano: loja.inauguracao,
          regiao: loja.regiao,
          selo: loja.selo?.toLowerCase(),
          exclusivos: exclusivos.length
            ? listar(exclusivos).toLowerCase()
            : undefined,
        },
      }));
    },
    [lojas, registrar],
  );

  const destino = destinoDoPedido(lojas);
  const direto = destino !== "#lojas";
  const comBarra = lojas.length > 0 && cfg.barraFixa;
  const sug = cfg.apoio.sugestoes;

  return (
    <>
      <main className={classes("tela", !comBarra && "sem-barra")}>
        {cfg.demonstracao && (
          <p className="demo">
            Conteúdo de demonstração. Não representa dados reais.
          </p>
        )}
        <Cabecalho
          cfg={cfg}
          geral={geral}
          aoClicar={() =>
            registrar("instagram_click", {
              secao: "cabecalho",
              botao: "perfil",
            })
          }
        />
        <Heroi
          cfg={cfg}
          destino={destino}
          whatsapp={whatsappDaPagina(lojas)}
          aoConversar={() =>
            registrar("whatsapp_click", { secao: "heroi", botao: "whatsapp" })
          }
          aoClicar={() =>
            registrar(direto ? "order_click" : "banner_click", {
              secao: "heroi",
              botao: "chamada",
            })
          }
        />
        <h2
          className="secao-titulo lojas-titulo"
          id="lojas"
          data-secao-mascote="lojas"
        >
          {cfg.textos.tituloLojas}
        </h2>
        <section className="lojas" aria-label="Nossas lojas">
          {lojas.map((l, i) => (
            <CartaoDaLoja
              key={l.id}
              loja={l}
              estado={estados[l.id]}
              visao={apresentarMetricas(
                metricas[l.chaveMetricas ?? l.id],
                estados[l.id].aberto,
              )}
              inicialAberta={i === inicial}
              aoAbrir={aoAbrirLoja}
              aoClicar={(botao, loja) =>
                registrar(
                  botao === "pedir"
                    ? "order_click"
                    : botao === "mapa"
                      ? "maps_click"
                      : "whatsapp_click",
                  { loja: loja.nome, secao: "lojas", botao },
                )
              }
            />
          ))}
          {!lojas.length && (
            <div className="vazio">Nenhuma loja disponível no momento.</div>
          )}
        </section>
        <Apoio
          cfg={cfg}
          aoClicar={(q) =>
            registrar(
              q === "reserva" ? "reservation_start" : "job_application_start",
              { secao: "apoio", botao: q },
            )
          }
        >
          {sug?.mostrar && (
            <Sugestao
              titulo={sug.titulo}
              sub={sug.sub}
              aoEnviar={() => registrar("feedback_submit", { secao: "apoio" })}
            />
          )}
        </Apoio>
        <Avaliacoes
          titulo={cfg.textos.tituloAvaliacoes}
          sub={cfg.textos.subAvaliacoes}
          avaliacoes={avaliacoes}
          nomeDaLoja={nomeDaLoja}
          aoExpandir={() => registrar("review_expand", { secao: "avaliacoes" })}
        />
        <Instagram
          titulo={cfg.textos.tituloInstagram}
          posts={cfg.instagram}
          perfil={cfg.redes.instagram}
          aoClicar={() =>
            registrar("instagram_click", { secao: "instagram", botao: "post" })
          }
        />
      </main>
      <Mascote
        cfg={cfg}
        estados={estados}
        comBarra={comBarra}
        variaveis={variaveis}
        lojaAberta={lojaAberta}
        aoAbrir={() => registrar("mascot_open")}
        aoClicar={(alvo, loja) =>
          registrar(alvo === "sac" ? "mascot_click" : "whatsapp_click", {
            loja: loja?.nome,
            secao: "mascote",
            botao: alvo,
          })
        }
      />
      {comBarra && (
        <div className="barra">
          <Chamada
            destino={destino}
            texto={cfg.textos.chamada}
            aoClicar={() =>
              registrar(direto ? "order_click" : "banner_click", {
                secao: "barra",
                botao: "chamada",
              })
            }
          />
        </div>
      )}
    </>
  );
}
