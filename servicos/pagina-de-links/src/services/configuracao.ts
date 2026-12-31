import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import {
  aplicarSecao,
  resumoDasMudancas,
  validarConfiguracao,
  type Campos,
} from "@/domain/conteudo";
import { podeAcessar, type Sessao } from "@/domain/painel";
import type { ConfiguracaoDoSite } from "@/domain/types";
import {
  acrescentar,
  comTrava,
  gravarDocumento,
  lerDocumento,
  removerDocumento,
} from "./armazenamento";

/**
 * De onde vem o conteúdo do site.
 *
 *   1. Se alguém já publicou pelo painel: DATA_DIR/configuracao.json.
 *   2. Senão: o arquivo de partida (SITE_CONFIG ou o de demonstração).
 *
 * As edições do painel vão primeiro para um rascunho (DATA_DIR/rascunho.json),
 * que só quem tem o papel de conteúdo enxerga, em prévia. Publicar troca o que
 * está no ar pelo rascunho, de uma vez.
 *
 * Quem consome só conhece carregarConfiguracao(). Amanhã a origem pode ser o
 * Tetteo, por empresa, marca e unidade, sem mudar quem chama.
 */
type Publicada = {
  revisao: number;
  em: string;
  por: string;
  secao: string;
  cfg: ConfiguracaoDoSite;
};
type Rascunho = {
  /** Revisão publicada sobre a qual o rascunho foi feito. */
  base: number;
  /** Conta os salvamentos, para avisar quem editava uma cópia velha. */
  n: number;
  em: string;
  por: string;
  cfg: ConfiguracaoDoSite;
};
export type Versao = Omit<Publicada, "cfg">;
const MAX_VERSOES = 20;

async function arquivoDePartida(): Promise<ConfiguracaoDoSite> {
  const arquivo = process.env.SITE_CONFIG
    ? path.resolve(/* turbopackIgnore: true */ process.env.SITE_CONFIG)
    : path.join(process.cwd(), "src/config/site.demo.json");
  const cfg = JSON.parse(
    await fs.readFile(arquivo, "utf8"),
  ) as ConfiguracaoDoSite;
  if (!cfg.marca?.nome || !Array.isArray(cfg.lojas))
    throw new Error(`Configuração inválida em ${arquivo}`);
  return cfg;
}

const inteira = (c: ConfiguracaoDoSite | undefined): c is ConfiguracaoDoSite =>
  !!c?.marca?.nome && Array.isArray(c.lojas);

export async function estadoDaConfiguracao(): Promise<{
  cfg: ConfiguracaoDoSite;
  revisao: number;
  em?: string;
  por?: string;
}> {
  const p = await lerDocumento<Publicada>("configuracao");
  // Um arquivo publicado que deixou de ser válido não derruba o site: volta ao de partida.
  if (inteira(p?.cfg))
    return { cfg: p!.cfg, revisao: p!.revisao, em: p!.em, por: p!.por };
  return { cfg: await arquivoDePartida(), revisao: 0 };
}

export async function carregarConfiguracao(): Promise<ConfiguracaoDoSite> {
  return (await estadoDaConfiguracao()).cfg;
}

/** Rascunho feito sobre outra revisão publicada não vale mais: é ignorado. */
async function rascunhoValido(revisaoNoAr: number): Promise<Rascunho | null> {
  const r = await lerDocumento<Rascunho>("rascunho");
  return r && inteira(r.cfg) && r.base === revisaoNoAr ? r : null;
}

/**
 * O que o painel edita: o rascunho, se houver; senão, o que está no ar.
 * `ficha` identifica exatamente o estado que a tela mostrou.
 */
export async function estadoDeTrabalho() {
  const noAr = await estadoDaConfiguracao();
  const rascunho = await rascunhoValido(noAr.revisao);
  return {
    noAr,
    rascunho: rascunho
      ? {
          em: rascunho.em,
          por: rascunho.por,
          mudancas: resumoDasMudancas(noAr.cfg, rascunho.cfg),
        }
      : null,
    cfg: rascunho?.cfg ?? noAr.cfg,
    ficha: `${noAr.revisao}.${rascunho?.n ?? 0}`,
  };
}

/**
 * Configuração para montar uma página. Com `?previa=` e sessão com o papel de
 * conteúdo, devolve o rascunho; para qualquer outra pessoa o parâmetro não
 * muda nada.
 */
export async function configuracaoDaPagina(
  pedeuPrevia: boolean,
  sessao: Sessao | null,
): Promise<{ cfg: ConfiguracaoDoSite; previa: boolean }> {
  if (pedeuPrevia && podeAcessar(sessao, "conteudo")) {
    const t = await estadoDeTrabalho();
    return { cfg: t.cfg, previa: true };
  }
  return { cfg: await carregarConfiguracao(), previa: false };
}

export const listarVersoes = async (): Promise<Versao[]> =>
  ((await lerDocumento<Publicada[]>("versoes")) ?? [])
    .map(({ revisao, em, por, secao }) => ({ revisao, em, por, secao }))
    .reverse();

type Resposta = { ok: true } | { ok: false; erros: string[] };
const DESATUALIZADA: Resposta = {
  ok: false,
  erros: [
    "Outra pessoa alterou o conteúdo enquanto você editava. Recarregue a página e refaça a mudança.",
  ],
};
const auditar = (quem: Sessao, acao: string, alvo: string, detalhe?: string) =>
  acrescentar("auditoria", {
    quando: new Date().toISOString(),
    usuario: quem.usuario,
    acao,
    alvo,
    detalhe,
  });

async function gravarRascunho(
  quem: Sessao,
  cfg: ConfiguracaoDoSite,
  base: number,
  nAnterior: number,
) {
  await gravarDocumento<Rascunho>("rascunho", {
    base,
    n: nAnterior + 1,
    em: new Date().toISOString(),
    por: quem.usuario,
    cfg,
  });
}

/** Aplica uma seção sobre o rascunho (ou sobre o que está no ar, se não há rascunho) e salva. Nada vai ao ar. */
export function salvarNoRascunho(
  quem: Sessao,
  secao: string,
  campos: Campos,
  ficha: string,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const t = await estadoDeTrabalho();
    if (ficha !== t.ficha) return DESATUALIZADA;
    const r = aplicarSecao(t.cfg, secao, campos);
    if (!r.ok) return r;
    await gravarRascunho(
      quem,
      r.cfg,
      t.noAr.revisao,
      Number(t.ficha.split(".")[1]),
    );
    await auditar(quem, "conteudo.rascunho", secao);
    return { ok: true };
  });
}

/** Carrega uma versão guardada no rascunho, para ser vista e publicada como qualquer outra mudança. */
export function carregarVersaoNoRascunho(
  quem: Sessao,
  revisaoAlvo: number,
  ficha: string,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const t = await estadoDeTrabalho();
    if (ficha !== t.ficha) return DESATUALIZADA;
    const alvo = ((await lerDocumento<Publicada[]>("versoes")) ?? []).find(
      (v) => v.revisao === revisaoAlvo,
    );
    if (!alvo) return { ok: false, erros: ["Versão não encontrada."] };
    const erros = validarConfiguracao(alvo.cfg);
    if (erros.length) return { ok: false, erros };
    await gravarRascunho(
      quem,
      alvo.cfg,
      t.noAr.revisao,
      Number(t.ficha.split(".")[1]),
    );
    await auditar(quem, "conteudo.rascunho", `versão ${revisaoAlvo}`);
    return { ok: true };
  });
}

export function descartarRascunho(
  quem: Sessao,
  ficha: string,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const t = await estadoDeTrabalho();
    if (ficha !== t.ficha) return DESATUALIZADA;
    if (!t.rascunho)
      return { ok: false, erros: ["Não há rascunho para descartar."] };
    await removerDocumento("rascunho");
    await auditar(
      quem,
      "conteudo.descartar",
      `sobre a revisão ${t.noAr.revisao}`,
    );
    return { ok: true };
  });
}

/** Põe o rascunho no ar. Guarda antes o que estava publicado, para poder voltar atrás. */
export function publicarRascunho(
  quem: Sessao,
  ficha: string,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const t = await estadoDeTrabalho();
    if (ficha !== t.ficha) return DESATUALIZADA;
    if (!t.rascunho)
      return { ok: false, erros: ["Não há mudanças para publicar."] };
    if (!t.rascunho.mudancas.length) {
      await removerDocumento("rascunho");
      return {
        ok: false,
        erros: ["O rascunho está igual ao que já está no ar."],
      };
    }
    // O rascunho foi validado a cada salvamento; confere de novo, inteiro, antes de ir ao ar.
    const erros = validarConfiguracao(t.cfg);
    if (erros.length) return { ok: false, erros };

    const em = new Date().toISOString();
    const anterior = await lerDocumento<Publicada>("configuracao");
    const versoes = (await lerDocumento<Publicada[]>("versoes")) ?? [];
    const guardar: Publicada = inteira(anterior?.cfg)
      ? anterior!
      : {
          revisao: 0,
          em,
          por: "arquivo de partida",
          secao: "inicial",
          cfg: t.noAr.cfg,
        };
    if (!versoes.some((v) => v.revisao === guardar.revisao))
      versoes.push(guardar);
    await gravarDocumento("versoes", versoes.slice(-MAX_VERSOES));
    const nova: Publicada = {
      revisao: t.noAr.revisao + 1,
      em,
      por: quem.usuario,
      secao: t.rascunho.mudancas.join(", "),
      cfg: t.cfg,
    };
    await gravarDocumento("configuracao", nova);
    await removerDocumento("rascunho");
    await auditar(
      quem,
      "conteudo.publicar",
      `revisão ${nova.revisao}`,
      nova.secao,
    );
    return { ok: true };
  });
}
