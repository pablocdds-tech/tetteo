import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import {
  aplicarSecao,
  validarConfiguracao,
  type Campos,
} from "@/domain/conteudo";
import type { Sessao } from "@/domain/painel";
import type { ConfiguracaoDoSite } from "@/domain/types";
import {
  acrescentar,
  comTrava,
  gravarDocumento,
  lerDocumento,
} from "./armazenamento";

/**
 * De onde vem o conteúdo do site.
 *
 *   1. Se alguém já publicou pelo painel: DATA_DIR/configuracao.json.
 *   2. Senão: o arquivo de partida (SITE_CONFIG ou o de demonstração).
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

export async function estadoDaConfiguracao(): Promise<{
  cfg: ConfiguracaoDoSite;
  revisao: number;
  em?: string;
  por?: string;
}> {
  const p = await lerDocumento<Publicada>("configuracao");
  // Um arquivo publicado que deixou de ser válido não derruba o site: volta ao de partida.
  if (p?.cfg?.marca?.nome && Array.isArray(p.cfg.lojas))
    return { cfg: p.cfg, revisao: p.revisao, em: p.em, por: p.por };
  return { cfg: await arquivoDePartida(), revisao: 0 };
}

export async function carregarConfiguracao(): Promise<ConfiguracaoDoSite> {
  return (await estadoDaConfiguracao()).cfg;
}

export const listarVersoes = async (): Promise<Versao[]> =>
  ((await lerDocumento<Publicada[]>("versoes")) ?? [])
    .map(({ revisao, em, por, secao }) => ({ revisao, em, por, secao }))
    .reverse();

type Resposta = { ok: true; revisao: number } | { ok: false; erros: string[] };

async function gravar(
  quem: Sessao,
  secao: string,
  cfg: ConfiguracaoDoSite,
  revisaoAtual: number,
  anterior: Publicada | null,
): Promise<Resposta> {
  const nova: Publicada = {
    revisao: revisaoAtual + 1,
    em: new Date().toISOString(),
    por: quem.usuario,
    secao,
    cfg,
  };
  // Guarda o que estava no ar antes de trocar, para poder voltar atrás.
  const versoes = (await lerDocumento<Publicada[]>("versoes")) ?? [];
  const guardar = anterior ?? {
    revisao: 0,
    em: nova.em,
    por: "arquivo de partida",
    secao: "inicial",
    cfg: await arquivoDePartida(),
  };
  if (!versoes.some((v) => v.revisao === guardar.revisao))
    versoes.push(guardar);
  await gravarDocumento("versoes", versoes.slice(-MAX_VERSOES));
  await gravarDocumento("configuracao", nova);
  await acrescentar("auditoria", {
    quando: nova.em,
    usuario: quem.usuario,
    acao: "conteudo.publicar",
    alvo: secao,
    detalhe: `revisão ${nova.revisao}`,
  });
  return { ok: true, revisao: nova.revisao };
}

/** Aplica uma seção e publica. Recusa se outra pessoa publicou desde que esta tela foi aberta. */
export function publicarSecao(
  quem: Sessao,
  secao: string,
  campos: Campos,
  revisaoDaTela: number,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const anterior = await lerDocumento<Publicada>("configuracao");
    const { cfg, revisao } = await estadoDaConfiguracao();
    if (revisaoDaTela !== revisao)
      return {
        ok: false,
        erros: [
          "Outra pessoa alterou o conteúdo enquanto você editava. Recarregue a página e refaça a mudança.",
        ],
      };
    const r = aplicarSecao(cfg, secao, campos);
    if (!r.ok) return r;
    return gravar(quem, secao, r.cfg, revisao, anterior);
  });
}

/** Volta a uma versão guardada. Ela é publicada como uma revisão nova: o histórico não é reescrito. */
export function restaurarVersao(
  quem: Sessao,
  revisaoAlvo: number,
  revisaoDaTela: number,
): Promise<Resposta> {
  return comTrava("configuracao", async () => {
    const anterior = await lerDocumento<Publicada>("configuracao");
    const { revisao } = await estadoDaConfiguracao();
    if (revisaoDaTela !== revisao)
      return {
        ok: false,
        erros: ["O conteúdo mudou enquanto você olhava. Recarregue a página."],
      };
    const alvo = ((await lerDocumento<Publicada[]>("versoes")) ?? []).find(
      (v) => v.revisao === revisaoAlvo,
    );
    if (!alvo) return { ok: false, erros: ["Versão não encontrada."] };
    const erros = validarConfiguracao(alvo.cfg);
    if (erros.length) return { ok: false, erros };
    return gravar(
      quem,
      `restaurar revisão ${revisaoAlvo}`,
      alvo.cfg,
      revisao,
      anterior,
    );
  });
}
