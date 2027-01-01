import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";

import {
  lerNomeDoMotivo,
  MOTIVOS_PADRAO,
  type MotivoOferecido,
} from "../schemas/perdas";

/**
 * OS MOTIVOS DE PERDA DA ORGANIZAÇÃO.
 *
 * A lista de botões da perda rápida era fixa no código. Cada cozinha perde
 * por motivos próprios — "Massa passou do ponto", "Devolução do salão" — e um
 * motivo que não está na lista vira "Outro", que não explica nada.
 *
 * Três regras:
 *
 *   SEM CADASTRO, VALE O PADRÃO    a organização que nunca mexeu continua
 *                                  vendo os nove motivos de sempre.
 *   A PRIMEIRA MUDANÇA ADOTA O     ao criar ou editar pela primeira vez, os
 *   PADRÃO                         padrões são copiados para o cadastro —
 *                                  ninguém perde oito motivos por criar um.
 *   O PASSADO NÃO SE REESCREVE     a perda grava o NOME em texto no
 *                                  movimento. Renomear ou desativar um motivo
 *                                  não muda nenhuma perda já registrada, e os
 *                                  relatórios continuam agrupando pelo texto.
 *
 * Cadastrar exige `estoque.conferir`.
 */

export type MotivoCadastrado = {
  /** `null` enquanto é só o padrão do código, ainda não copiado. */
  id: string | null;
  nome: string;
  exigeObservacao: boolean;
  ativo: boolean;
  ordem: number;
};

const igual = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");

/** Os motivos que a tela de perda oferece, na ordem. */
export async function motivosParaRegistrar(
  contexto: ContextoSessao,
): Promise<MotivoOferecido[]> {
  const cadastrados = await db.motivoDePerda.findMany({
    where: { organizacaoId: contexto.organizacao.id },
    orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    select: { nome: true, exigeObservacao: true, ativo: true },
  });
  if (cadastrados.length === 0) return MOTIVOS_PADRAO;
  return cadastrados
    .filter((m) => m.ativo)
    .map((m) => ({ nome: m.nome, exigeObservacao: m.exigeObservacao }));
}

/** O cadastro, para a tela de configuração. */
export async function listarMotivos(contexto: ContextoSessao): Promise<{
  /** `false` = a organização ainda usa os padrões do sistema. */
  personalizado: boolean;
  motivos: MotivoCadastrado[];
}> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const cadastrados = await db.motivoDePerda.findMany({
    where: { organizacaoId: contexto.organizacao.id },
    orderBy: [{ ordem: "asc" }, { nome: "asc" }],
  });
  if (cadastrados.length === 0) {
    return {
      personalizado: false,
      motivos: MOTIVOS_PADRAO.map((m, indice) => ({
        id: null,
        nome: m.nome,
        exigeObservacao: m.exigeObservacao,
        ativo: true,
        ordem: (indice + 1) * 10,
      })),
    };
  }
  return {
    personalizado: true,
    motivos: cadastrados.map((m) => ({
      id: m.id,
      nome: m.nome,
      exigeObservacao: m.exigeObservacao,
      ativo: m.ativo,
      ordem: m.ordem,
    })),
  };
}

/** Copia os padrões para o cadastro, se ele ainda está vazio. */
async function adotarPadroes(
  tx: Prisma.TransactionClient,
  organizacaoId: string,
) {
  // Duas pessoas personalizando ao mesmo tempo: a trava por organização faz
  // a segunda esperar e encontrar os padrões já copiados.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"motivo-de-perda:" + organizacaoId}))`;
  if ((await tx.motivoDePerda.count({ where: { organizacaoId } })) > 0) return;
  await tx.motivoDePerda.createMany({
    data: MOTIVOS_PADRAO.map((m, indice) => ({
      organizacaoId,
      nome: m.nome,
      exigeObservacao: m.exigeObservacao,
      ordem: (indice + 1) * 10,
    })),
  });
}

function exigirCadastro(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("cadastrar motivos de perda");
  }
}

export type DadosDoMotivo = {
  /** Ausente = novo. */
  id?: string | null;
  /** O nome de um padrão ainda não copiado, quando se edita um deles. */
  nomeAtual?: string | null;
  nome: string;
  exigeObservacao: boolean;
  ordem: number;
};

export async function salvarMotivo(
  contexto: ContextoSessao,
  dados: DadosDoMotivo,
) {
  exigirCadastro(contexto);
  const organizacaoId = contexto.organizacao.id;

  const lido = lerNomeDoMotivo(dados.nome);
  if (!lido.ok) throw new Error(lido.erro);
  if (!Number.isInteger(dados.ordem) || dados.ordem < 0 || dados.ordem > 9999) {
    throw new Error("A ordem precisa ser um número de 0 a 9999.");
  }

  await db.$transaction(async (tx) => {
    await adotarPadroes(tx, organizacaoId);
    const todos = await tx.motivoDePerda.findMany({ where: { organizacaoId } });

    // Editar um padrão que acabou de ser copiado: ele é achado pelo nome.
    const alvo = dados.id
      ? todos.find((m) => m.id === dados.id)
      : dados.nomeAtual
        ? todos.find((m) => igual(m.nome, dados.nomeAtual!))
        : null;
    if ((dados.id || dados.nomeAtual) && !alvo) {
      throw new Error("Motivo não encontrado.");
    }
    if (todos.some((m) => m.id !== alvo?.id && igual(m.nome, lido.nome))) {
      throw new Error(`Já existe um motivo chamado "${lido.nome}".`);
    }

    const campos = {
      nome: lido.nome,
      exigeObservacao: dados.exigeObservacao,
      ordem: dados.ordem,
    };
    const gravado = alvo
      ? await tx.motivoDePerda.update({ where: { id: alvo.id }, data: campos })
      : await tx.motivoDePerda.create({ data: { organizacaoId, ...campos } });

    await tx.auditoria.create({
      data: {
        organizacaoId,
        unidadeId: contexto.unidadeAtiva?.id ?? null,
        usuarioId: contexto.usuario.id,
        entidade: "MotivoDePerda",
        entidadeId: gravado.id,
        acao: alvo ? "ALTEROU" : "CRIOU",
        valoresAntes: alvo
          ? {
              nome: alvo.nome,
              exigeObservacao: alvo.exigeObservacao,
              ordem: alvo.ordem,
            }
          : undefined,
        valoresDepois: campos,
      },
    });
  });
}

/**
 * Ativa ou desativa um motivo. Nada é apagado: o desativado some dos botões e
 * continua no cadastro, para poder voltar.
 *
 * O último motivo ativo não pode ser desativado — a perda rápida exige um
 * motivo, e sem nenhum botão ninguém registraria mais nada.
 */
export async function definirMotivoAtivo(
  contexto: ContextoSessao,
  alvo: { id: string | null; nome: string },
  ativo: boolean,
) {
  exigirCadastro(contexto);
  const organizacaoId = contexto.organizacao.id;

  await db.$transaction(async (tx) => {
    await adotarPadroes(tx, organizacaoId);
    const todos = await tx.motivoDePerda.findMany({ where: { organizacaoId } });
    const motivo = alvo.id
      ? todos.find((m) => m.id === alvo.id)
      : todos.find((m) => igual(m.nome, alvo.nome));
    if (!motivo) throw new Error("Motivo não encontrado.");
    if (motivo.ativo === ativo) return;

    if (!ativo && todos.filter((m) => m.ativo).length <= 1) {
      throw new Error(
        "Este é o último motivo ativo. Ative ou crie outro antes de desativá-lo.",
      );
    }
    await tx.motivoDePerda.update({
      where: { id: motivo.id },
      data: { ativo },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId,
        unidadeId: contexto.unidadeAtiva?.id ?? null,
        usuarioId: contexto.usuario.id,
        entidade: "MotivoDePerda",
        entidadeId: motivo.id,
        acao: "ALTEROU",
        valoresAntes: { ativo: motivo.ativo },
        valoresDepois: { ativo, nome: motivo.nome },
      },
    });
  });
}
