import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import { nomeNormalizado } from "../schemas/apresentacao";

import { exigirUnidade } from "./contagens";

/**
 * OS LUGARES DO ESTOQUE — câmara fria, estoque seco, balcão.
 *
 * São da LOJA, e a ordem deles é o caminho que a pessoa faz ao contar.
 *
 * NADA É APAGADO: contagens, notas e movimentos antigos apontam para o lugar.
 * O que não serve mais é desativado — e só quando está vazio, porque desativar
 * uma prateleira com mercadoria esconderia o saldo sem ele ter saído da loja.
 *
 * Gravar exige `estoque.lancar`.
 */

export type LugarDoEstoque = {
  id: string;
  nome: string;
  ativo: boolean;
  /** Quantos insumos têm posição aqui, com ou sem saldo. */
  insumos: number;
};

const LIMITE_DO_NOME = 40;

export async function listarLugares(
  contexto: ContextoSessao,
): Promise<LugarDoEstoque[]> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const lugares = await db.localEstoque.findMany({
    where: { unidadeId: unidade.id },
    select: {
      id: true,
      nome: true,
      ativo: true,
      _count: { select: { posicoes: true } },
    },
    orderBy: [{ ativo: "desc" }, { ordem: "asc" }, { nome: "asc" }],
  });
  return lugares.map((l) => ({
    id: l.id,
    nome: l.nome,
    ativo: l.ativo,
    insumos: l._count.posicoes,
  }));
}

function podeEditar(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("alterar os lugares do estoque");
  }
  return exigirUnidade(contexto);
}

const auditar = (
  tx: Prisma.TransactionClient,
  contexto: ContextoSessao,
  unidadeId: string,
  acao: "CRIOU" | "ALTEROU",
  entidadeId: string,
  antes: Prisma.InputJsonObject | null,
  depois: Prisma.InputJsonObject,
) =>
  tx.auditoria.create({
    data: {
      organizacaoId: contexto.organizacao.id,
      unidadeId,
      usuarioId: contexto.usuario.id,
      entidade: "LocalEstoque",
      entidadeId,
      acao,
      ...(antes ? { valoresAntes: antes } : {}),
      valoresDepois: depois,
    },
  });

/** Cria um lugar (`id` nulo) no fim do caminho, ou muda o nome de um. */
export async function salvarLugar(
  contexto: ContextoSessao,
  dados: { id: string | null; nome: string },
): Promise<{ id: string }> {
  const unidade = podeEditar(contexto);

  const nome = dados.nome.trim().replace(/\s+/g, " ");
  if (nome.length < 2) throw new Error("Dê um nome ao lugar.");
  if (nome.length > LIMITE_DO_NOME) {
    throw new Error(`Use até ${LIMITE_DO_NOME} letras no nome.`);
  }

  return transacaoSerializavel(async (tx) => {
    const existentes = await tx.localEstoque.findMany({
      where: { unidadeId: unidade.id },
      select: { id: true, nome: true, ordem: true, ativo: true },
    });
    const homonimo = existentes.find(
      (l) =>
        l.id !== dados.id && nomeNormalizado(l.nome) === nomeNormalizado(nome),
    );
    if (homonimo) {
      throw new Error(
        homonimo.ativo
          ? `Esta loja já tem um lugar chamado "${homonimo.nome}".`
          : `Já existe "${homonimo.nome}", desativado. Reative-o em vez de criar outro.`,
      );
    }

    if (dados.id) {
      const atual = existentes.find((l) => l.id === dados.id);
      if (!atual) throw new Error("Lugar não encontrado nesta loja.");
      if (atual.nome === nome) return { id: atual.id };
      await tx.localEstoque.update({ where: { id: atual.id }, data: { nome } });
      await auditar(
        tx,
        contexto,
        unidade.id,
        "ALTEROU",
        atual.id,
        { nome: atual.nome },
        { nome },
      );
      return { id: atual.id };
    }

    const ordem = existentes.reduce((m, l) => Math.max(m, l.ordem), -1) + 1;
    const criado = await tx.localEstoque.create({
      data: { unidadeId: unidade.id, nome, ordem },
      select: { id: true },
    });
    await auditar(tx, contexto, unidade.id, "CRIOU", criado.id, null, {
      nome,
      ordem,
    });
    return criado;
  });
}

/** Troca o lugar com o vizinho ativo de cima ou de baixo no caminho. */
export async function moverLugar(
  contexto: ContextoSessao,
  lugarId: string,
  sentido: "subir" | "descer",
) {
  const unidade = podeEditar(contexto);

  await transacaoSerializavel(async (tx) => {
    const ativos = await tx.localEstoque.findMany({
      where: { unidadeId: unidade.id, ativo: true },
      select: { id: true, ordem: true },
      orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    });
    const de = ativos.findIndex((l) => l.id === lugarId);
    if (de < 0) throw new Error("Lugar não encontrado nesta loja.");
    const para = sentido === "subir" ? de - 1 : de + 1;
    if (para < 0 || para >= ativos.length) return;

    const ids = ativos.map((l) => l.id);
    [ids[de], ids[para]] = [ids[para], ids[de]];
    // Renumera todos: lugares antigos nasceram com a mesma ordem (0), e
    // trocar 0 por 0 não moveria nada.
    for (const [ordem, id] of ids.entries()) {
      await tx.localEstoque.update({ where: { id }, data: { ordem } });
    }
    await auditar(
      tx,
      contexto,
      unidade.id,
      "ALTEROU",
      lugarId,
      { posicao: de },
      { posicao: para },
    );
  });
}

/** Desativa um lugar vazio e sem uso, ou reativa um desativado. */
export async function definirLugarAtivo(
  contexto: ContextoSessao,
  lugarId: string,
  ativo: boolean,
) {
  const unidade = podeEditar(contexto);

  await transacaoSerializavel(async (tx) => {
    const lugar = await tx.localEstoque.findFirst({
      where: { id: lugarId, unidadeId: unidade.id },
      select: { id: true, nome: true, ativo: true },
    });
    if (!lugar) throw new Error("Lugar não encontrado nesta loja.");
    if (lugar.ativo === ativo) return;

    if (!ativo) {
      const [comSaldo, contagens, rotinas, caixas, outros] = await Promise.all([
        tx.posicaoEstoque.count({
          where: { localId: lugar.id, quantidade: { not: 0 } },
        }),
        tx.contagem.count({
          where: {
            localId: lugar.id,
            status: { in: ["ABERTA", "ENVIADA", "RECONTAGEM"] },
          },
        }),
        tx.rotinaDeContagem.count({
          where: { localId: lugar.id, ativo: true },
        }),
        // O caixa aberto baixa as vendas deste lugar: sem ele, a próxima
        // venda falharia no balcão.
        tx.pdvCaixa.count({
          where: { localEstoqueId: lugar.id, fechadoEm: null },
        }),
        tx.localEstoque.count({
          where: { unidadeId: unidade.id, ativo: true, id: { not: lugar.id } },
        }),
      ]);
      if (comSaldo > 0) {
        throw new Error(
          `${lugar.nome} ainda tem ${comSaldo} ${comSaldo === 1 ? "insumo" : "insumos"} com saldo. Transfira ou conte antes de desativar.`,
        );
      }
      if (contagens > 0) {
        throw new Error(`${lugar.nome} tem contagem em andamento.`);
      }
      if (rotinas > 0) {
        throw new Error(
          `${lugar.nome} tem rotina de contagem ativa. Desative a rotina antes.`,
        );
      }
      if (caixas > 0) {
        throw new Error(
          `${lugar.nome} é o estoque de um caixa aberto. Feche o caixa antes.`,
        );
      }
      if (outros === 0) {
        throw new Error("A loja precisa de pelo menos um lugar ativo.");
      }
    }

    await tx.localEstoque.update({
      where: { id: lugar.id },
      data: { ativo },
    });
    await auditar(
      tx,
      contexto,
      unidade.id,
      "ALTEROU",
      lugar.id,
      { ativo: lugar.ativo },
      { ativo },
    );
  });
}
