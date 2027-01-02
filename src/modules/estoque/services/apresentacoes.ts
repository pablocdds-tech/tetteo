import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emMilesimos } from "@/lib/exato";
import { db } from "@/server/db";

import { lerFator, nomeNormalizado } from "../schemas/apresentacao";

import { exigirUnidade } from "./contagens";
import { saldoOcultoPara } from "./despensa";

/**
 * AS APRESENTAÇÕES DE UM INSUMO — como ele é comprado e como ele é contado.
 *
 * "Fardo c/ 12", "Bisnaga 1,5 kg", "Porção 80 g". São linhas de
 * `EmbalagemCompra`: a tabela nasceu para a compra e, desde janeiro de 2027,
 * serve também à contagem (`usoNaCompra`, `usoNaContagem`) — é a mesma
 * pergunta, "quantas unidades-base cabem nisto".
 *
 * Três regras:
 *
 *   FATOR > 0       um fardo de zero latas faria a contagem valer zero.
 *   NOME ÚNICO      por insumo, ignorando maiúscula e espaço: dois "Fardo"
 *                   com fatores diferentes é a confusão que isto evita.
 *   NADA É APAGADO  notas e contagens antigas apontam para a apresentação.
 *                   Quem não serve mais é DESATIVADA: some das telas de
 *                   lançar, fica na história.
 *
 * Gravar exige `estoque.lancar` — o mesmo de quem lança nota, que é quem
 * sabe como a mercadoria chega. O cadastro do INSUMO (nome, unidade) é do
 * Cardápio e não é tocado aqui.
 */

export type ApresentacaoDoInsumo = {
  id: string;
  nome: string;
  /** Texto decimal: "12", "1.5", "0.08". */
  fator: string;
  usoNaCompra: boolean;
  usoNaContagem: boolean;
  ordem: number;
  ativo: boolean;
  padrao: boolean;
};

export type InsumoComApresentacoes = {
  id: string;
  nome: string;
  categoria: string | null;
  unidadeMedida: "KG" | "G" | "L" | "ML" | "UN";
  rotulo: string;
  apresentacoes: ApresentacaoDoInsumo[];
  /** Onde o insumo tem posição nesta loja, com o saldo e a ordem na folha. */
  lugares: {
    localId: string;
    local: string;
    /** `null` para quem conta e não confere: a contagem dele é cega. */
    milesimos: number | null;
    ordemNaContagem: number | null;
  }[];
};

const textoDoFator = (fator: Prisma.Decimal) =>
  fator.toFixed(4).replace(/\.?0+$/, "");

export async function obterInsumoComApresentacoes(
  contexto: ContextoSessao,
  insumoId: string,
): Promise<InsumoComApresentacoes | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const saldoVisivel = !saldoOcultoPara(contexto);

  const insumo = await db.insumo.findFirst({
    where: {
      id: insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: {
      id: true,
      nome: true,
      categoria: true,
      unidadeMedida: true,
      unidadeRotulo: true,
      embalagens: { orderBy: [{ ordem: "asc" }, { nome: "asc" }] },
      posicoes: {
        where: { unidadeId: unidade.id, local: { ativo: true } },
        select: {
          localId: true,
          quantidade: true,
          ordemNaContagem: true,
          local: { select: { nome: true, ordem: true } },
        },
      },
    },
  });
  if (!insumo) return null;

  return {
    id: insumo.id,
    nome: insumo.nome,
    categoria: insumo.categoria,
    unidadeMedida: insumo.unidadeMedida,
    rotulo: insumo.unidadeRotulo ?? insumo.unidadeMedida,
    apresentacoes: insumo.embalagens.map((e) => ({
      id: e.id,
      nome: e.nome,
      fator: textoDoFator(e.fator),
      usoNaCompra: e.usoNaCompra,
      usoNaContagem: e.usoNaContagem,
      ordem: e.ordem,
      ativo: e.ativo,
      padrao: e.padrao,
    })),
    lugares: insumo.posicoes
      .sort((a, b) => a.local.ordem - b.local.ordem)
      .map((p) => ({
        localId: p.localId,
        local: p.local.nome,
        milesimos: saldoVisivel ? emMilesimos(p.quantidade) : null,
        ordemNaContagem: p.ordemNaContagem,
      })),
  };
}

export type DadosDaApresentacao = {
  /** Ausente = nova. */
  id?: string | null;
  nome: string;
  /** Como foi digitado: "12", "1,5". */
  fator: string;
  usoNaCompra: boolean;
  usoNaContagem: boolean;
  ordem: number;
};

async function insumoDaOrganizacao(contexto: ContextoSessao, insumoId: string) {
  const insumo = await db.insumo.findFirst({
    where: {
      id: insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!insumo) throw new Error("Insumo não encontrado.");
}

function auditar(
  contexto: ContextoSessao,
  acao: "CRIOU" | "ALTEROU",
  entidadeId: string,
  antes: unknown,
  depois: unknown,
) {
  return db.auditoria.create({
    data: {
      organizacaoId: contexto.organizacao.id,
      unidadeId: contexto.unidadeAtiva?.id ?? null,
      usuarioId: contexto.usuario.id,
      entidade: "EmbalagemCompra",
      entidadeId,
      acao,
      valoresAntes:
        antes === null ? undefined : JSON.parse(JSON.stringify(antes)),
      valoresDepois: JSON.parse(JSON.stringify(depois)),
    },
  });
}

/** Cadastra ou altera uma apresentação. */
export async function salvarApresentacao(
  contexto: ContextoSessao,
  insumoId: string,
  dados: DadosDaApresentacao,
): Promise<{ id: string }> {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("cadastrar apresentações");
  }
  await insumoDaOrganizacao(contexto, insumoId);

  const nome = dados.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 2) throw new Error("Dê um nome à apresentação.");
  if (nome.length > 60) throw new Error("O nome está longo demais.");

  const fator = lerFator(dados.fator);
  if (!fator.ok) throw new Error(fator.erro);

  if (!dados.usoNaCompra && !dados.usoNaContagem) {
    throw new Error(
      "Marque onde a apresentação vale: na compra, na contagem ou nas duas.",
    );
  }
  if (!Number.isInteger(dados.ordem) || dados.ordem < 0 || dados.ordem > 999) {
    throw new Error("A ordem precisa ser um número de 0 a 999.");
  }

  // O banco garante o nome EXATO único; "fardo c/ 12" e "Fardo C/ 12" ele
  // aceitaria como dois. A conferência abaixo fecha essa porta — inclusive
  // contra as desativadas, que continuam donas do nome.
  const existentes = await db.embalagemCompra.findMany({
    where: { insumoId },
    select: { id: true, nome: true, ativo: true },
  });
  const homonima = existentes.find(
    (e) =>
      e.id !== dados.id && nomeNormalizado(e.nome) === nomeNormalizado(nome),
  );
  if (homonima) {
    throw new Error(
      homonima.ativo
        ? `Este insumo já tem uma apresentação chamada "${homonima.nome}".`
        : `Já existe "${homonima.nome}", desativada. Reative-a em vez de criar outra.`,
    );
  }

  const campos = {
    nome,
    fator: fator.decimal,
    usoNaCompra: dados.usoNaCompra,
    usoNaContagem: dados.usoNaContagem,
    ordem: dados.ordem,
  };

  try {
    if (dados.id) {
      const antes = await db.embalagemCompra.findFirst({
        where: { id: dados.id, insumoId },
      });
      if (!antes) throw new Error("Apresentação não encontrada.");
      await db.embalagemCompra.update({
        where: { id: antes.id },
        data: campos,
      });
      await auditar(contexto, "ALTEROU", antes.id, antes, campos);
      return { id: antes.id };
    }

    const criada = await db.embalagemCompra.create({
      data: { insumoId, ...campos },
      select: { id: true },
    });
    await auditar(contexto, "CRIOU", criada.id, null, campos);
    return criada;
  } catch (erro) {
    if (
      erro instanceof Prisma.PrismaClientKnownRequestError &&
      erro.code === "P2002"
    ) {
      throw new Error(`Este insumo já tem uma apresentação chamada "${nome}".`);
    }
    throw erro;
  }
}

/** Desativa (ou reativa) uma apresentação. Nada é apagado. */
export async function definirApresentacaoAtiva(
  contexto: ContextoSessao,
  insumoId: string,
  apresentacaoId: string,
  ativo: boolean,
) {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("alterar apresentações");
  }
  await insumoDaOrganizacao(contexto, insumoId);

  const antes = await db.embalagemCompra.findFirst({
    where: { id: apresentacaoId, insumoId },
    select: { id: true, ativo: true },
  });
  if (!antes) throw new Error("Apresentação não encontrada.");
  if (antes.ativo === ativo) return;

  await db.embalagemCompra.update({
    where: { id: antes.id },
    data: { ativo },
  });
  await auditar(
    contexto,
    "ALTEROU",
    antes.id,
    { ativo: antes.ativo },
    { ativo },
  );
}

/**
 * A ordem do insumo na folha de contagem de cada lugar.
 *
 * A folha segue o caminho que a pessoa faz na câmara fria; esta é a posição
 * deste insumo nesse caminho. Vazio = sem ordem própria (vai para o fim, em
 * ordem alfabética). Só mexe em posições que já existem nesta loja.
 */
export async function salvarOrdemNaContagem(
  contexto: ContextoSessao,
  insumoId: string,
  ordens: { localId: string; ordem: number | null }[],
) {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("alterar a ordem da contagem");
  }
  const unidade = exigirUnidade(contexto);
  await insumoDaOrganizacao(contexto, insumoId);

  for (const o of ordens) {
    if (
      o.ordem !== null &&
      (!Number.isInteger(o.ordem) || o.ordem < 0 || o.ordem > 9999)
    ) {
      throw new Error("A ordem precisa ser um número de 0 a 9999.");
    }
  }

  await db.$transaction([
    ...ordens.map((o) =>
      db.posicaoEstoque.updateMany({
        where: { insumoId, localId: o.localId, unidadeId: unidade.id },
        data: { ordemNaContagem: o.ordem },
      }),
    ),
    db.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "PosicaoEstoque",
        entidadeId: insumoId,
        acao: "ALTEROU",
        valoresDepois: { ordemNaContagem: ordens },
      },
    }),
  ]);
}
