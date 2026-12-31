import { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { gravarArquivo } from "@/server/arquivos";
import { db } from "@/server/db";
import { prepararFotoPublica } from "@/server/foto-publica";
import {
  aplicarSecao,
  resumoDasMudancas,
  validarConfiguracao,
  type Campos,
} from "../pagina/conteudo";
import { conteudoInicial } from "../pagina/inicial";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";

/**
 * O CONTEÚDO DA PÁGINA.
 *
 * Toda edição vai primeiro para o rascunho; publicar troca, de uma vez, o que
 * está no ar pelo rascunho, e guarda a versão anterior. A `ficha` identifica o
 * estado que a tela mostrou: se outra pessoa mexeu no meio, o salvamento é
 * recusado em vez de apagar o trabalho dela.
 */
type Transacao = Prisma.TransactionClient;
export const ENTIDADE_IMAGEM = "LinksPagina";
const VERSOES_GUARDADAS = 20;
const MUDOU =
  "Outra pessoa alterou o conteúdo enquanto você editava. Recarregue a página e refaça a mudança.";
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const ler = (v: Prisma.JsonValue) => v as unknown as ConfiguracaoDoSite;
type Pagina = Prisma.LinksPaginaGetPayload<object>;

export const conteudoDePartida = (ctx: ContextoSessao) =>
  conteudoInicial(
    ctx.organizacao.nome,
    ctx.unidadeAtiva?.nome ?? ctx.organizacao.nome,
  );

function montar(ctx: ContextoSessao, p: Pagina | null) {
  const noAr = p?.revisao ? ler(p.conteudo) : conteudoDePartida(ctx);
  const rascunho = p?.rascunho ? ler(p.rascunho) : null;
  return {
    cfg: rascunho ?? noAr,
    ficha: `${p?.revisao ?? 0}.${p?.rascunhoNumero ?? 0}`,
    publicada: p?.publicada ?? false,
    canalAvisosId: p?.canalAvisosId ?? null,
    noAr: {
      revisao: p?.revisao ?? 0,
      em: p?.publicadoEm?.toISOString() ?? null,
      por: p?.publicadoPor ?? null,
    },
    rascunho: rascunho
      ? {
          em: p?.rascunhoEm?.toISOString() ?? null,
          por: p?.rascunhoPor ?? null,
          mudancas: resumoDasMudancas(noAr, rascunho),
        }
      : null,
  };
}
export type EstadoDoConteudo = ReturnType<typeof montar>;

export async function consultarConteudo(
  ctx: ContextoSessao,
): Promise<EstadoDoConteudo> {
  const escopo = await exigirEscopo(ctx);
  return montar(
    ctx,
    await db.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
    }),
  );
}

export async function listarVersoes(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx);
  return db.linksVersao.findMany({
    where: escopo,
    orderBy: { revisao: "desc" },
    take: VERSOES_GUARDADAS,
    select: { revisao: true, mudancas: true, por: true, criadoEm: true },
  });
}

/** Uma edição por vez em cada unidade, com a ficha conferida depois da trava. */
async function editar<T>(
  ctx: ContextoSessao,
  ficha: string,
  operacao: (
    tx: Transacao,
    escopo: EscopoLinks,
    pagina: Pagina | null,
    estado: EstadoDoConteudo,
  ) => Promise<T>,
): Promise<T> {
  const escopo = await exigirEscopo(ctx, "links.editar");
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links:${escopo.organizacaoId}:${escopo.unidadeId}`},0))`;
    const pagina = await tx.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
    });
    const estado = montar(ctx, pagina);
    if (estado.ficha !== ficha) throw new ErroLinks(MUDOU);
    return operacao(tx, escopo, pagina, estado);
  });
}

async function auditar(
  tx: Transacao,
  ctx: ContextoSessao,
  escopo: EscopoLinks,
  entidadeId: string,
  depois: Record<string, unknown>,
) {
  await tx.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade: "LinksPagina",
      entidadeId,
      acao: "ALTEROU",
      valoresDepois: json(depois),
    },
  });
}

async function gravarRascunho(
  tx: Transacao,
  ctx: ContextoSessao,
  escopo: EscopoLinks,
  cfg: ConfiguracaoDoSite,
  oQue: string,
) {
  const dados = {
    rascunho: json(cfg),
    rascunhoEm: new Date(),
    rascunhoPor: ctx.usuario.nome,
  };
  const p = await tx.linksPagina.upsert({
    where: { organizacaoId_unidadeId: escopo },
    create: {
      ...escopo,
      ...dados,
      conteudo: json(conteudoDePartida(ctx)),
      rascunhoNumero: 1,
    },
    update: { ...dados, rascunhoNumero: { increment: 1 } },
  });
  await auditar(tx, ctx, escopo, p.id, { rascunho: oQue });
}

export function salvarSecao(
  ctx: ContextoSessao,
  secao: string,
  campos: Campos,
  ficha: string,
) {
  return editar(ctx, ficha, async (tx, escopo, _p, { cfg }) => {
    const r = aplicarSecao(cfg, secao, campos);
    if (!r.ok) throw new ErroLinks(...r.erros);
    await conferirImagens(tx, escopo, r.cfg);
    await gravarRascunho(tx, ctx, escopo, r.cfg, secao);
  });
}

export function carregarVersao(
  ctx: ContextoSessao,
  revisao: number,
  ficha: string,
) {
  return editar(ctx, ficha, async (tx, escopo) => {
    const alvo = await tx.linksVersao.findUnique({
      where: { organizacaoId_unidadeId_revisao: { ...escopo, revisao } },
    });
    if (!alvo) throw new ErroLinks("Versão não encontrada.");
    const cfg = ler(alvo.conteudo);
    const erros = validarConfiguracao(cfg);
    if (erros.length) throw new ErroLinks(...erros);
    await gravarRascunho(tx, ctx, escopo, cfg, `versão ${revisao}`);
  });
}

export function descartarRascunho(ctx: ContextoSessao, ficha: string) {
  return editar(ctx, ficha, async (tx, escopo, p) => {
    if (!p?.rascunho) throw new ErroLinks("Não há rascunho para descartar.");
    await limparRascunho(tx, p.id);
    await auditar(tx, ctx, escopo, p.id, { rascunho: "descartado" });
  });
}
const limparRascunho = (tx: Transacao, id: string) =>
  tx.linksPagina.update({
    where: { id },
    data: {
      rascunho: Prisma.DbNull,
      rascunhoEm: null,
      rascunhoPor: null,
      // Continua contando: a ficha de uma tela antiga nunca volta a valer.
      rascunhoNumero: { increment: 1 },
    },
  });

/** Põe o rascunho no ar. Sem rascunho, só recoloca no ar o que já foi publicado. */
export async function publicar(ctx: ContextoSessao, ficha: string) {
  try {
    await editar(ctx, ficha, async (tx, escopo, p, estado) => {
      if (!p?.rascunho && !(p?.revisao && !p.publicada))
        throw new ErroLinks("Não há mudanças para publicar.");
      const erros = validarConfiguracao(estado.cfg);
      if (erros.length) throw new ErroLinks(...erros);
      const agora = new Date();
      const revisao = p.rascunho ? p.revisao + 1 : p.revisao;
      if (p.rascunho) {
        await tx.linksVersao.create({
          data: {
            ...escopo,
            revisao,
            mudancas:
              estado.rascunho?.mudancas.join(", ") || "Primeira publicação",
            por: ctx.usuario.nome,
            conteudo: json(estado.cfg),
          },
        });
        await tx.linksVersao.deleteMany({
          where: { ...escopo, revisao: { lte: revisao - VERSOES_GUARDADAS } },
        });
        await limparRascunho(tx, p.id);
      }
      await tx.linksPagina.update({
        where: { id: p.id },
        data: {
          publicada: true,
          revisao,
          conteudo: json(estado.cfg),
          publicadoEm: agora,
          publicadoPor: ctx.usuario.nome,
        },
      });
      await auditar(tx, ctx, escopo, p.id, { publicada: true, revisao });
    });
  } catch (erro) {
    if (
      erro instanceof Prisma.PrismaClientKnownRequestError &&
      erro.code === "P2002"
    )
      throw new ErroLinks(
        "O endereço público já mostra a página de outra unidade. Tire aquela do ar antes de publicar esta.",
      );
    throw erro;
  }
}

export function tirarDoAr(ctx: ContextoSessao, ficha: string) {
  return editar(ctx, ficha, async (tx, escopo, p) => {
    if (!p?.publicada) throw new ErroLinks("A página já está fora do ar.");
    await tx.linksPagina.update({
      where: { id: p.id },
      data: { publicada: false },
    });
    await auditar(tx, ctx, escopo, p.id, { publicada: false });
  });
}

// ---------------------------------------------------------------- imagens

export const imagensDoConteudo = (cfg: unknown) => [
  ...new Set(
    [...JSON.stringify(cfg).matchAll(/"\/foto\/([a-z0-9]{20,40})"/g)].map(
      (m) => m[1],
    ),
  ),
];

/** A página é pública: só entra imagem enviada por esta tela, nesta unidade. */
async function conferirImagens(
  tx: Transacao,
  escopo: EscopoLinks,
  cfg: ConfiguracaoDoSite,
) {
  const ids = imagensDoConteudo(cfg);
  if (!ids.length) return;
  const minhas = await tx.arquivo.count({
    where: {
      ...escopo,
      id: { in: ids },
      entidade: ENTIDADE_IMAGEM,
      excluidoEm: null,
    },
  });
  if (minhas !== ids.length)
    throw new ErroLinks(
      "Uma das imagens não está mais disponível. Envie de novo e troque o endereço.",
    );
}

export async function listarImagens(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx);
  return db.arquivo.findMany({
    where: { ...escopo, entidade: ENTIDADE_IMAGEM, excluidoEm: null },
    orderBy: { criadoEm: "desc" },
    take: 60,
    select: { id: true, tamanho: true },
  });
}

export async function enviarImagem(ctx: ContextoSessao, bytes: Uint8Array) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const { id } = await gravarArquivo({
    ...escopo,
    enviadoPorId: ctx.usuario.id,
    bytes: await prepararFotoPublica(bytes),
    nomeOriginal: "pagina-de-links.webp",
    permissaoLeitura: "links.ver",
  });
  await db.arquivo.update({
    where: { id },
    data: { entidade: ENTIDADE_IMAGEM, entidadeId: escopo.unidadeId },
  });
  return id;
}
