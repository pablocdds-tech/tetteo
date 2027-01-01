"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  milharBr,
  notaBr,
  notaGeral,
  ordenarAvaliacoes,
} from "../../pagina/avaliacoes";
import { entregandoAgora, type EntregaPublica } from "../../pagina/entrega";
import { estadoDaLoja, type EstadoDaLoja } from "../../pagina/horarios";
import {
  destinoDoPedido,
  listar,
  lojaInicial,
  servicosExclusivos,
  whatsappDaPagina,
} from "../../pagina/lojas";
import { apresentarMetricas, type MetricasDaLoja } from "../../pagina/metricas";
import type { NomeDoEvento } from "../../pagina/origem";
import type { ConfiguracaoDoSite, Loja } from "../../pagina/types";
import { Apoio } from "./apoio";
import { AvaliacoesDoGoogle } from "./avaliacoes-do-google";
import { Avaliacoes } from "./avaliacoes";
import { Cabecalho } from "./cabecalho";
import { BotoesLivres } from "./botoes-livres";
import { Vitrine } from "./vitrine";
import { destaquesDeHoje } from "../../pagina/vitrine";
import { CaminhoDaEntrega } from "./caminho-da-entrega";
import { CartaoDaLoja } from "./cartao-da-loja";
import { Chamada, Heroi } from "./heroi";
import { Instagram } from "./instagram";
import { Mascote } from "./mascote";
import { Sugestao } from "./sugestao";
import { classes } from "./classes";
import { rastreamentoValido } from "../../pagina/rastreamento";
import { medir } from "./medicao";
import { Privacidade } from "./privacidade";
import { registrarToque } from "./toque";

type Props = {
  cfg: ConfiguracaoDoSite;
  agoraInicial: string;
  metricasIniciais: Record<string, MetricasDaLoja>;
  entregaInicial: EntregaPublica | null;
  /** Links do lugar no Google Maps, quando a conta está ligada. */
  google?: { avaliar: string; ver: string } | null;
  /** Vista pela equipe antes de publicar: não conta visita nem envia nada. */
  previa?: boolean;
};

export function PaginaDeLinks({
  cfg,
  agoraInicial,
  metricasIniciais,
  entregaInicial,
  google,
  previa = false,
}: Props) {
  const [agora, setAgora] = useState(() => new Date(agoraInicial));
  const [metricas, setMetricas] = useState(metricasIniciais);
  const [entrega, setEntrega] = useState(entregaInicial);
  const [lojaAberta, setLojaAberta] = useState<{
    loja: Loja;
    variaveis: Record<string, string | number | undefined>;
    n: number;
  } | null>(null);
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
    (evento: NomeDoEvento, item?: string) => {
      if (previa) return;
      registrarToque(evento, item);
      medir(evento);
    },
    [previa],
  );
  useEffect(() => registrar("page_view"), [registrar]);

  // Tempos: relê de tempos em tempos; aba escondida não busca. Uma falha apaga as
  // médias medidas, que envelhecem rápido; a escolha da equipe fica até a próxima leitura.
  const { intervaloMs } = cfg.metricas;
  useEffect(() => {
    if (previa) return;
    const ler = () => {
      if (document.hidden) return;
      fetch("/api/tempos")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          setMetricas(j?.lojas ?? {});
          if (j) setEntrega(j.entrega ?? null);
        })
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
  }, [intervaloMs, previa]);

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
      registrar("store_select");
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
  const contas = previa ? null : rastreamentoValido(cfg.rastreamento);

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
          aoClicar={() => registrar("instagram_click")}
        />
        <Heroi
          cfg={cfg}
          destino={destino}
          aberta={lojas.some((l) => estados[l.id].aberto)}
          whatsapp={whatsappDaPagina(lojas)}
          aoConversar={() => registrar("whatsapp_click")}
          aoClicar={() => registrar(direto ? "order_click" : "banner_click")}
        />
        {entrega && entregandoAgora(lojas, estados, agora) && (
          <CaminhoDaEntrega entrega={entrega} />
        )}
        <Vitrine
          titulo={cfg.vitrine?.titulo ?? ""}
          itens={destaquesDeHoje(cfg, agora)}
          aoClicar={(id) => registrar("highlight_click", id)}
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
              aoClicar={(botao) =>
                registrar(
                  botao === "pedir"
                    ? "order_click"
                    : botao === "mapa"
                      ? "maps_click"
                      : "whatsapp_click",
                )
              }
            />
          ))}
          {!lojas.length && (
            <div className="vazio">Nenhuma loja disponível no momento.</div>
          )}
        </section>
        <BotoesLivres
          botoes={cfg.botoes ?? []}
          aoClicar={(id) => registrar("link_click", id)}
        />
        <Apoio
          cfg={cfg}
          aoClicar={(q) =>
            registrar(
              q === "reserva" ? "reservation_start" : "job_application_start",
            )
          }
        >
          {sug?.mostrar && (
            <Sugestao
              previa={previa}
              titulo={sug.titulo}
              sub={sug.sub}
              aoEnviar={() => registrar("feedback_submit")}
            />
          )}
        </Apoio>
        <Avaliacoes
          titulo={cfg.textos.tituloAvaliacoes}
          sub={cfg.textos.subAvaliacoes}
          avaliacoes={avaliacoes}
          nomeDaLoja={nomeDaLoja}
          aoExpandir={() => registrar("review_expand")}
        />
        {google && <AvaliacoesDoGoogle {...google} />}
        <Instagram
          titulo={cfg.textos.tituloInstagram}
          posts={cfg.instagram}
          perfil={cfg.redes.instagram}
          aoClicar={() => registrar("instagram_click")}
        />
        {contas && <Privacidade contas={contas} comBarra={comBarra} />}
        {!previa && (
          <p className="rodape">
            {/* Carrega de novo de propósito: a medição não segue para as outras páginas. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/privacidade">Privacidade e termos</a>
          </p>
        )}
      </main>
      <Mascote
        cfg={cfg}
        estados={estados}
        comBarra={comBarra}
        variaveis={variaveis}
        lojaAberta={lojaAberta}
        aoAbrir={() => registrar("mascot_open")}
        aoClicar={(alvo) =>
          registrar(alvo === "sac" ? "mascot_click" : "whatsapp_click")
        }
      />
      {comBarra && (
        <div className="barra">
          <Chamada
            destino={destino}
            texto={cfg.textos.chamada}
            aoClicar={() => registrar(direto ? "order_click" : "banner_click")}
          />
        </div>
      )}
    </>
  );
}
