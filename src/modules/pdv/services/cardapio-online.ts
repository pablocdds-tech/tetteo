import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import type { AparenciaExterna } from "@/lib/catalogo-externo";
import { ArquivoRecusado, gravarArquivo } from "@/server/arquivos";
import { db } from "@/server/db";
import { prepararFotoPublica } from "@/server/foto-publica";
import {
  CHAVE_LOGO,
  chaveOpcao,
  chaveProduto,
  coberturaPublica,
  montarCardapio,
  type CardapioPublico,
  type CoberturaPublica,
  type ItemVitrine,
} from "../online/cardapio";
import {
  configInicial,
  esquemaConfigLoja,
  type ConfigLoja,
} from "../online/config";
import {
  situacaoDaLoja,
  textoDaSituacao,
  type SituacaoLoja,
} from "../online/horario";
import { ErroPdv } from "../schemas/erro";
import type { ProdutoPdv } from "../types";
import { listarAreasDaUnidade } from "./entregas";
import { exigirEscopo, type EscopoPdv } from "./escopo";
import { catalogo } from "./pdv";

type Transacao = Prisma.TransactionClient;
const json = (valor: unknown) =>
  JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue;
const versao = z.number().int().min(0).max(2_000_000_000);
const esquemaFalta = z.array(z.string().max(120)).max(500);
export const ENTIDADE_FOTO = "PdvVitrine";
const MUDOU =
  "O cardápio online mudou em outra tela. Atualize a página antes de salvar.";

type LojaBanco = Prisma.PdvLojaOnlineGetPayload<object>;
export type LojaOnline = EscopoPdv & {
  id: string;
  config: ConfigLoja;
  emFalta: string[];
  pausadaAte: Date | null;
};
const lerLoja = (l: LojaBanco): LojaOnline => ({
  id: l.id,
  organizacaoId: l.organizacaoId,
  unidadeId: l.unidadeId,
  config: esquemaConfigLoja.parse(l.conteudo),
  emFalta: esquemaFalta.parse(l.emFalta),
  pausadaAte: l.pausadaAte,
});

async function auditar(
  tx: Transacao,
  ctx: ContextoSessao,
  escopo: EscopoPdv,
  entidadeId: string,
  depois: unknown,
  antes?: unknown,
) {
  await tx.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade: "PdvLojaOnline",
      entidadeId,
      acao: antes === undefined ? "CRIOU" : "ALTEROU",
      valoresAntes: antes === undefined ? undefined : json(antes),
      valoresDepois: json(depois),
    },
  });
}
async function lojaTravada(tx: Transacao, escopo: EscopoPdv) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pdv-online:${escopo.organizacaoId}:${escopo.unidadeId}`},0))`;
  return tx.pdvLojaOnline.findUnique({
    where: { organizacaoId_unidadeId: escopo },
  });
}
const exigirLoja = (loja: LojaBanco | null) => {
  if (!loja)
    throw new ErroPdv("Salve os dados do cardápio online antes de continuar.");
  return loja;
};

export type ConfigOnline = {
  publicada: boolean;
  versao: number;
  config: ConfigLoja;
  emFalta: string[];
  pausadaAte: string | null;
  situacao: string;
  areasAtivas: number;
  produtos: ProdutoPdv[];
  vitrine: ItemVitrine[];
};
export async function consultarConfigOnline(
  ctx: ContextoSessao,
  agora = new Date(),
): Promise<ConfigOnline> {
  const escopo = await exigirEscopo(ctx, "pdv.ver");
  const [loja, produtos, vitrine, areas] = await Promise.all([
    db.pdvLojaOnline.findUnique({
      where: { organizacaoId_unidadeId: escopo },
    }),
    catalogo(db, escopo.organizacaoId),
    lerVitrine(escopo),
    listarAreasDaUnidade(escopo),
  ]);
  const lida = loja && lerLoja(loja);
  const config = lida?.config ?? configInicial(ctx.organizacao.nome);
  return {
    publicada: loja?.publicada ?? false,
    versao: loja?.versao ?? 0,
    config,
    emFalta: lida?.emFalta ?? [],
    pausadaAte:
      loja?.pausadaAte && loja.pausadaAte > agora
        ? loja.pausadaAte.toISOString()
        : null,
    situacao: textoDaSituacao(
      situacaoDaLoja(config, loja?.pausadaAte ?? null, agora),
    ),
    areasAtivas: areas.length,
    produtos,
    vitrine,
  };
}

export async function salvarConfigOnline(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  const dados = z
    .object({ versao, config: esquemaConfigLoja })
    .strict()
    .parse(entrada);
  return db.$transaction(async (tx) => {
    const antes = await lojaTravada(tx, escopo);
    if ((antes?.versao ?? 0) !== dados.versao) throw new ErroPdv(MUDOU);
    if (antes?.publicada) await conferirPublicacao(tx, escopo, dados.config);
    const loja = await tx.pdvLojaOnline.upsert({
      where: { organizacaoId_unidadeId: escopo },
      create: { ...escopo, conteudo: json(dados.config) },
      update: { conteudo: json(dados.config), versao: { increment: 1 } },
    });
    await auditar(tx, ctx, escopo, loja.id, dados.config, antes?.conteudo);
    return loja.versao;
  });
}

async function conferirPublicacao(
  tx: Transacao,
  escopo: EscopoPdv,
  config: ConfigLoja,
) {
  if (!config.aceitaEntrega && !config.aceitaRetirada)
    throw new ErroPdv("Aceite entrega, retirada ou as duas para publicar.");
  if (!config.formas.length)
    throw new ErroPdv("Escolha pelo menos uma forma de pagamento.");
  if (!config.horarios.some((d) => d.aberto))
    throw new ErroPdv("Informe o horário de pelo menos um dia da semana.");
  if (
    config.aceitaEntrega &&
    !(await tx.pdvAreaEntrega.count({ where: { ...escopo, ativa: true } }))
  )
    throw new ErroPdv(
      "Cadastre pelo menos uma área de entrega ativa, ou deixe só a retirada.",
    );
}
export async function publicarCardapio(ctx: ContextoSessao, entrada: unknown) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  const dados = z
    .object({ versao, publicada: z.boolean() })
    .strict()
    .parse(entrada);
  try {
    return await db.$transaction(async (tx) => {
      const loja = exigirLoja(await lojaTravada(tx, escopo));
      if (loja.versao !== dados.versao) throw new ErroPdv(MUDOU);
      if (dados.publicada)
        await conferirPublicacao(tx, escopo, lerLoja(loja).config);
      const depois = await tx.pdvLojaOnline.update({
        where: { id: loja.id },
        data: { publicada: dados.publicada, versao: { increment: 1 } },
      });
      await auditar(
        tx,
        ctx,
        escopo,
        loja.id,
        { publicada: depois.publicada },
        { publicada: loja.publicada },
      );
      return depois.versao;
    });
  } catch (erro) {
    if (
      erro instanceof Prisma.PrismaClientKnownRequestError &&
      erro.code === "P2002"
    )
      throw new ErroPdv(
        "O endereço público já mostra o cardápio de outra unidade. Tire aquele do ar antes de publicar este.",
      );
    throw erro;
  }
}

/** Pausa rápida da operação: em minutos, até o fim do dia, ou zero para voltar. */
export async function pausarCardapio(
  ctx: ContextoSessao,
  entrada: unknown,
  agora = new Date(),
) {
  const escopo = await exigirEscopo(ctx, "pdv.operar");
  const { minutos } = z
    .object({
      minutos: z.union([z.literal([0, 15, 30, 60, 120]), z.literal("HOJE")]),
    })
    .strict()
    .parse(entrada);
  let ate: Date | null = null;
  if (minutos === "HOJE") {
    // Cinco da manhã: depois de qualquer expediente que vire a meia-noite.
    ate = new Date(agora);
    ate.setUTCHours(8, 0, 0, 0);
    if (ate <= agora) ate.setUTCDate(ate.getUTCDate() + 1);
  } else if (minutos) ate = new Date(agora.getTime() + minutos * 60_000);
  return db.$transaction(async (tx) => {
    const loja = exigirLoja(await lojaTravada(tx, escopo));
    await tx.pdvLojaOnline.update({
      where: { id: loja.id },
      data: { pausadaAte: ate },
    });
    await auditar(
      tx,
      ctx,
      escopo,
      loja.id,
      { pausadaAte: ate },
      { pausadaAte: loja.pausadaAte },
    );
    return ate?.toISOString() ?? null;
  });
}
export async function marcarEmFalta(ctx: ContextoSessao, entrada: unknown) {
  const escopo = await exigirEscopo(ctx, "pdv.operar");
  const dados = z
    .object({ chave: z.string().min(1).max(120), emFalta: z.boolean() })
    .strict()
    .parse(entrada);
  return db.$transaction(async (tx) => {
    const loja = exigirLoja(await lojaTravada(tx, escopo));
    const chaves = await chavesDoCatalogo(tx, escopo.organizacaoId);
    if (dados.emFalta && !chaves.has(dados.chave))
      throw new ErroPdv("Este item não está mais no catálogo.");
    const antes = lerLoja(loja).emFalta;
    // Chave de produto que saiu do catálogo não fica ocupando a lista.
    const depois = antes.filter((c) => c !== dados.chave && chaves.has(c));
    if (dados.emFalta) depois.push(dados.chave);
    await tx.pdvLojaOnline.update({
      where: { id: loja.id },
      data: { emFalta: depois },
    });
    await auditar(
      tx,
      ctx,
      escopo,
      loja.id,
      { emFalta: depois },
      { emFalta: antes },
    );
    return depois;
  });
}
async function chavesDoCatalogo(tx: Transacao, organizacaoId: string) {
  const produtos = await catalogo(tx, organizacaoId);
  return new Set([
    CHAVE_LOGO,
    ...produtos.map((p) => chaveProduto(p.id)),
    ...produtos.flatMap((p) =>
      p.grupos.flatMap((g) => g.opcoes.map((o) => chaveOpcao(o.nome))),
    ),
  ]);
}

// ---------------------------------------------------------------- vitrine

export async function lerVitrine({
  organizacaoId,
  unidadeId,
}: EscopoPdv): Promise<ItemVitrine[]> {
  return db.pdvVitrine.findMany({
    where: { organizacaoId, unidadeId },
    select: { chave: true, descricao: true, arquivoId: true },
  });
}
const esquemaVitrine = z
  .object({
    chave: z.string().min(1).max(120),
    descricao: z.string().trim().max(400).optional(),
    arquivoId: z.string().min(1).max(100).nullable().optional(),
  })
  .strict();
/** Só muda o que veio: guardar a foto não apaga a descrição, e vice-versa. */
export async function salvarVitrine(ctx: ContextoSessao, entrada: unknown) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  const { chave, ...dados } = esquemaVitrine.parse(entrada);
  await db.$transaction(async (tx) => {
    if (!(await chavesDoCatalogo(tx, escopo.organizacaoId)).has(chave))
      throw new ErroPdv("Este item não está mais no catálogo.");
    // Vitrine é pública: só entra arquivo que nasceu como foto de vitrine.
    if (
      dados.arquivoId &&
      !(await tx.arquivo.count({
        where: {
          ...escopo,
          id: dados.arquivoId,
          entidade: ENTIDADE_FOTO,
          excluidoEm: null,
        },
      }))
    )
      throw new ErroPdv("Esta foto não está disponível para a vitrine.");
    await tx.pdvVitrine.upsert({
      where: { organizacaoId_unidadeId_chave: { ...escopo, chave } },
      create: { ...escopo, chave, ...dados },
      update: dados,
    });
  });
}
export async function enviarFotoDaVitrine(
  ctx: ContextoSessao,
  chave: string,
  bytes: Uint8Array,
) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  if (!(await chavesDoCatalogo(db, escopo.organizacaoId)).has(chave))
    throw new ErroPdv("Este item não está mais no catálogo.");
  const pronta = await prepararFotoPublica(bytes);
  const { id } = await gravarArquivo({
    ...escopo,
    enviadoPorId: ctx.usuario.id,
    bytes: pronta,
    nomeOriginal: "vitrine.webp",
    permissaoLeitura: "pdv.ver",
  });
  await db.arquivo.update({
    where: { id },
    data: { entidade: ENTIDADE_FOTO, entidadeId: escopo.unidadeId },
  });
  await salvarVitrine(ctx, { chave, arquivoId: id });
  return id;
}

/**
 * Traz textos e fotos de fora para o que ainda está vazio. O que alguém já
 * escreveu ou enviou aqui nunca é trocado, então repetir é seguro.
 */
export async function preencherVitrine(
  ctx: ContextoSessao,
  externos: AparenciaExterna[],
  baixar: (endereco: string) => Promise<Uint8Array | null>,
) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  const [chaves, origens, atuais] = await Promise.all([
    chavesDoCatalogo(db, escopo.organizacaoId),
    db.pdvProduto.findMany({
      where: { organizacaoId: escopo.organizacaoId, origem: { not: null } },
      select: { fichaId: true, origem: true },
    }),
    lerVitrine(escopo),
  ]);
  const porOrigem = new Map(
    origens.map((o) => [o.origem, chaveProduto(o.fichaId)]),
  );
  const comFoto = new Set(
    atuais.filter((v) => v.arquivoId).map((v) => v.chave),
  );
  const textos = new Map<string, string>();
  const fotos = new Map<string, string>();
  for (const { de, descricao, foto } of externos) {
    const chave =
      "origem" in de ? porOrigem.get(de.origem) : chaveOpcao(de.opcao);
    if (!chave || !chaves.has(chave)) continue;
    if (descricao && !textos.has(chave))
      textos.set(chave, descricao.slice(0, 400));
    if (foto && !fotos.has(chave) && !comFoto.has(chave))
      fotos.set(chave, foto);
  }
  const resultado = { textos: 0, fotos: 0, falhas: 0 };
  await db.$transaction(async (tx) => {
    await tx.pdvVitrine.createMany({
      data: [...textos.keys()].map((chave) => ({ ...escopo, chave })),
      skipDuplicates: true,
    });
    for (const [chave, descricao] of textos)
      resultado.textos += (
        await tx.pdvVitrine.updateMany({
          where: { ...escopo, chave, descricao: "" },
          data: { descricao },
        })
      ).count;
  });
  for (const [chave, endereco] of fotos) {
    const bytes = await baixar(endereco);
    try {
      if (!bytes) throw new ArquivoRecusado("A foto não veio.");
      await enviarFotoDaVitrine(ctx, chave, bytes);
      resultado.fotos++;
    } catch (erro) {
      if (!(erro instanceof ArquivoRecusado)) throw erro;
      resultado.falhas++;
    }
  }
  return resultado;
}

// ---------------------------------------------------------------- público

export async function lojaPublicada(tx: Transacao = db) {
  const loja = await tx.pdvLojaOnline.findFirst({ where: { publicada: true } });
  if (!loja) return null;
  const ativa = await tx.unidade.count({
    where: {
      id: loja.unidadeId,
      organizacaoId: loja.organizacaoId,
      ativa: true,
      excluidoEm: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
  });
  return ativa ? lerLoja(loja) : null;
}
export type PaginaDoCardapio = {
  loja: {
    nome: string;
    whatsapp: string;
    endereco: string;
    logo: string | null;
    aceitaRetirada: boolean;
    retiradaMinutos: number;
    minimoCentavos: number;
    formas: ConfigLoja["formas"];
  };
  geradoEm: number;
  situacao: SituacaoLoja;
  situacaoTexto: string;
  cardapio: CardapioPublico;
  /** Nulo quando a loja não entrega. */
  cobertura: CoberturaPublica | null;
};
export async function carregarCardapioPublico(
  agora = new Date(),
): Promise<PaginaDoCardapio | null> {
  const loja = await lojaPublicada();
  if (!loja) return null;
  const [produtos, vitrine, areas] = await Promise.all([
    catalogo(db, loja.organizacaoId),
    lerVitrine(loja),
    listarAreasDaUnidade(loja),
  ]);
  const { config } = loja;
  const situacao = situacaoDaLoja(config, loja.pausadaAte, agora);
  return {
    loja: {
      nome: config.nome,
      whatsapp: config.whatsapp,
      endereco: config.endereco,
      logo: vitrine.find((v) => v.chave === CHAVE_LOGO)?.arquivoId ?? null,
      aceitaRetirada: config.aceitaRetirada,
      retiradaMinutos: config.retiradaMinutos,
      minimoCentavos: config.minimoCentavos,
      formas: config.formas,
    },
    geradoEm: agora.getTime(),
    situacao,
    situacaoTexto: textoDaSituacao(situacao),
    cardapio: montarCardapio({
      produtos,
      categorias: config.categorias,
      destaques: config.destaques,
      emFalta: loja.emFalta,
      vitrine,
    }),
    cobertura: config.aceitaEntrega ? coberturaPublica(areas) : null,
  };
}
/** A rota pública de fotos entrega somente o que a vitrine no ar usa. */
export async function arquivoPublicoDaVitrine(arquivoId: string) {
  const loja = await lojaPublicada();
  if (!loja) return false;
  const uso = await db.pdvVitrine.count({
    where: {
      organizacaoId: loja.organizacaoId,
      unidadeId: loja.unidadeId,
      arquivoId,
    },
  });
  return uso > 0;
}
