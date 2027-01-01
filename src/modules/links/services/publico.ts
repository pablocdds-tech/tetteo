import { db } from "@/server/db";
import { horasDosPedidos } from "@/server/tempos-de-entrega";
import { entregaPublica, type Entrega } from "../pagina/entrega";
import { relogioLocal } from "../pagina/horarios";
import type { MetricasDaLoja } from "../pagina/metricas";
import { classificarOrigem } from "../pagina/numeros";
import { EVENTOS, type NomeDoEvento } from "../pagina/origem";
import { postsDaConta } from "./conexoes";
import { codigosDosParceiros } from "./numeros";
import { validarSugestao } from "../pagina/sugestao";
import { medirLoja } from "../pagina/tempos";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { imagensDoConteudo } from "./conteudo";
import { ErroLinks, type EscopoLinks } from "./escopo";

/** O que o cliente alcança, sem conta: sempre a única página que está no ar. */
export type PaginaNoAr = EscopoLinks & {
  cfg: ConfiguracaoDoSite;
  canalAvisosId: string | null;
  entrega: Entrega | null;
};

/** O que vai para o navegador: os textos dos avisos são assunto da equipe. */
export const paraOCliente = (cfg: ConfiguracaoDoSite): ConfiguracaoDoSite => ({
  ...cfg,
  avisos: undefined,
  // Promoção guardada para depois não pode vazar no código da página.
  vitrine: cfg.vitrine && {
    ...cfg.vitrine,
    itens: cfg.vitrine.itens.filter((d) => !d.oculto),
  },
});

export async function paginaNoAr(): Promise<PaginaNoAr | null> {
  const p = await db.linksPagina.findFirst({ where: { publicada: true } });
  if (!p) return null;
  const ativa = await db.unidade.count({
    where: {
      id: p.unidadeId,
      organizacaoId: p.organizacaoId,
      ativa: true,
      excluidoEm: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
  });
  if (!ativa) return null;
  return {
    organizacaoId: p.organizacaoId,
    unidadeId: p.unidadeId,
    cfg: p.conteudo as unknown as ConfiguracaoDoSite,
    canalAvisosId: p.canalAvisosId,
    entrega: p.entrega as Entrega | null,
  };
}

/** Só a imagem que aparece no que está no ar agora. */
export async function imagemNoAr(id: string) {
  const pagina = await paginaNoAr();
  if (!pagina) return false;
  if (imagensDoConteudo(pagina.cfg).includes(id)) return true;
  return !!(await postsDaConta(pagina))?.some(
    (p) => p.imagem === `/foto/${id}`,
  );
}

const lojaMedida = (cfg: ConfiguracaoDoSite) =>
  cfg.lojas.find((l) => l.id === cfg.metricas.lojaId) ?? cfg.lojas[0];

/** Todo visitante pergunta de tempos em tempos: uma conta serve para todos. */
const VALIDADE_MS = 15_000;
const guardadas = new Map<string, { ate: number; medida: MetricasDaLoja }>();

export async function medirTempos(
  { organizacaoId, unidadeId }: EscopoLinks,
  cfg: ConfiguracaoDoSite,
  agora = new Date(),
  baixaNaEntrega = cfg.metricas.baixaNaEntrega === true,
): Promise<MetricasDaLoja> {
  const loja = lojaMedida(cfg);
  if (!loja) return { mostrar: false, motivo: "sem_dados" };
  const pedidos = await horasDosPedidos(
    { organizacaoId, unidadeId },
    new Date(agora.getTime() - 24 * 3_600_000),
  );
  return medirLoja(
    pedidos.map((p) => ({
      id: p.id,
      tipo: p.entrega ? "delivery" : "retirada",
      cancelado: p.cancelado,
      agendado: p.agendado,
      criadoEm: p.criadoEm.toISOString(),
      prontoEm: p.prontoEm?.toISOString(),
      saiuEm: p.saiuEm?.toISOString(),
      entregueEm: p.entregueEm?.toISOString(),
    })),
    agora,
    {
      minutoDoDia: relogioLocal(agora, loja.fusoHorario).minuto,
      baixaNaEntrega,
    },
  );
}

/** O tempo de entrega escolhido pela equipe, como o cliente vê. */
export const entregaDaPagina = (
  { cfg, entrega }: Pick<PaginaNoAr, "cfg" | "entrega">,
  agora = new Date(),
) =>
  entregaPublica(
    entrega,
    cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza",
    agora,
  );

/** Tempos por loja, na forma que a página lê. Desligado = nada. */
export async function temposDaPagina(
  escopo: EscopoLinks,
  cfg: ConfiguracaoDoSite,
): Promise<Record<string, MetricasDaLoja>> {
  const loja = lojaMedida(cfg);
  if (cfg.metricas.fonte !== "pedidos" || !loja) return {};
  const chave = `${escopo.unidadeId}:${cfg.metricas.baixaNaEntrega === true}`;
  let g = guardadas.get(chave);
  if (!g || g.ate < Date.now()) {
    g = {
      ate: Date.now() + VALIDADE_MS,
      medida: await medirTempos(escopo, cfg),
    };
    guardadas.set(chave, g);
  }
  return { [loja.chaveMetricas ?? loja.id]: g.medida };
}

export async function receberSugestao(entrada: {
  nome: string;
  texto: string;
}) {
  const erro = validarSugestao(entrada);
  if (erro) throw new ErroLinks(erro.mensagem);
  const pagina = await paginaNoAr();
  if (!pagina?.cfg.apoio.sugestoes?.mostrar)
    throw new ErroLinks("As sugestões estão fechadas no momento.");
  await db.linksSugestao.create({
    data: {
      organizacaoId: pagina.organizacaoId,
      unidadeId: pagina.unidadeId,
      nome: entrada.nome.trim(),
      texto: entrada.texto.trim(),
    },
  });
}

/** Soma um ao dia. Não guarda quem foi, de onde veio nem com que aparelho. */
export async function contarToque(
  evento: unknown,
  agora = new Date(),
  { origem, item }: { origem?: unknown; item?: unknown } = {},
) {
  if (!EVENTOS.includes(evento as NomeDoEvento)) return false;
  const pagina = await paginaNoAr();
  if (!pagina) return false;
  const { organizacaoId, unidadeId, cfg } = pagina;
  const { data: dia } = relogioLocal(
    agora,
    cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza",
  );
  // Só entra o que existe na página: o navegador pode mandar qualquer coisa.
  const itens =
    evento === "highlight_click"
      ? (cfg.vitrine?.itens ?? [])
      : evento === "link_click"
        ? (cfg.botoes ?? [])
        : [];
  const chave = {
    organizacaoId,
    unidadeId,
    dia,
    evento: evento as string,
    origem: classificarOrigem(
      origem,
      await codigosDosParceiros({ organizacaoId, unidadeId }),
    ),
    item: itens.find((i) => i.id === item)?.id ?? "",
  };
  await db.linksContagem.upsert({
    where: { organizacaoId_unidadeId_dia_evento_origem_item: chave },
    create: { ...chave, total: 1 },
    update: { total: { increment: 1 } },
  });
  return true;
}
