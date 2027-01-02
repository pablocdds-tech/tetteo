import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emCentavos, emMilesimos } from "@/lib/exato";
import { sigla } from "@/lib/unidades";
import { db } from "@/server/db";

import {
  agruparCompras,
  variacaoDePreco,
  type CompraDoInsumo,
  type Variacao,
} from "../schemas/precos";

import { exigirUnidade } from "./contagens";

/**
 * O PREÇO PAGO, NOTA A NOTA.
 *
 * Lê só notas LANÇADAS desta loja: rascunho ainda pode mudar e cancelada não
 * aconteceu. É o que foi pago, não o que foi cotado — a cotação é de Compras.
 *
 * Quem vê: `estoque.custos` ou `estoque.lancar`, a mesma regra dos valores em
 * Entradas.
 */

export const podeVerPrecos = (contexto: ContextoSessao) =>
  pode(contexto, "estoque.custos") || pode(contexto, "estoque.lancar");

/** Até onde se procura a compra anterior de um insumo comprado agora. */
const MEMORIA_DIAS = 365;
const DIA = 86_400_000;

const CAMPOS = {
  insumoId: true,
  quantidade: true,
  valorTotal: true,
  nota: {
    select: {
      id: true,
      numero: true,
      recebidaEm: true,
      lancadaEm: true,
      fornecedor: { select: { nome: true } },
    },
  },
} as const;

type Item = {
  insumoId: string;
  quantidade: { toString(): string };
  valorTotal: { toString(): string };
  nota: {
    id: string;
    numero: string | null;
    recebidaEm: Date;
    lancadaEm: Date | null;
    fornecedor: { nome: string };
  };
};

const comoCompra = (item: Item) => ({
  notaId: item.nota.id,
  recebidaEm: item.nota.recebidaEm,
  lancadaEm: item.nota.lancadaEm,
  fornecedor: item.nota.fornecedor.nome,
  numero: item.nota.numero,
  milesimos: emMilesimos(item.quantidade),
  centavos: emCentavos(item.valorTotal),
});

/** As compras de um insumo nesta loja, da mais recente para a mais antiga. */
export async function comprasDoInsumo(
  contexto: ContextoSessao,
  insumoId: string,
  limite = 6,
): Promise<{ compras: CompraDoInsumo[]; variacao: Variacao | null }> {
  if (!podeVerPrecos(contexto)) throw new SemPermissao("ver preços de compra");
  const unidade = exigirUnidade(contexto);

  const itens = await db.notaEntradaItem.findMany({
    where: {
      insumoId,
      insumo: { organizacaoId: contexto.organizacao.id },
      nota: { unidadeId: unidade.id, status: "LANCADA" },
    },
    select: CAMPOS,
    orderBy: { nota: { recebidaEm: "desc" } },
    // Uma nota pode trazer o insumo em mais de uma linha: a folga garante as
    // `limite` compras inteiras depois de agrupar.
    take: limite * 10,
  });
  const compras = agruparCompras(itens.map(comoCompra));
  return {
    compras: compras.slice(0, limite),
    variacao: variacaoDePreco(compras),
  };
}

export type LinhaDePreco = Variacao & {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;
};

export type VariacoesDePreco = {
  dias: number;
  linhas: LinhaDePreco[];
  /** Comprados no período sem compra anterior para comparar. */
  semComparacao: number;
  /** Só o que SUBIU: a soma do que se pagou a mais nas últimas compras. */
  aMaisCentavos: number;
};

/** O que mudou de preço entre as compras dos últimos `dias` e as anteriores. */
export async function variacoesDePreco(
  contexto: ContextoSessao,
  opcoes: { dias: number; agora?: Date },
): Promise<VariacoesDePreco> {
  if (!podeVerPrecos(contexto)) throw new SemPermissao("ver preços de compra");
  const unidade = exigirUnidade(contexto);
  const agora = opcoes.agora ?? new Date();
  const desde = new Date(agora.getTime() - opcoes.dias * DIA);

  const comprados = await db.notaEntradaItem.findMany({
    where: {
      insumo: { organizacaoId: contexto.organizacao.id, excluidoEm: null },
      nota: {
        unidadeId: unidade.id,
        status: "LANCADA",
        recebidaEm: { gte: desde, lte: agora },
      },
    },
    select: { insumoId: true },
    distinct: ["insumoId"],
  });
  const ids = comprados.map((c) => c.insumoId);

  const [itens, insumos] = await Promise.all([
    db.notaEntradaItem.findMany({
      where: {
        insumoId: { in: ids },
        nota: {
          unidadeId: unidade.id,
          status: "LANCADA",
          recebidaEm: {
            gte: new Date(desde.getTime() - MEMORIA_DIAS * DIA),
            lte: agora,
          },
        },
      },
      select: CAMPOS,
    }),
    db.insumo.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        nome: true,
        categoria: true,
        unidadeMedida: true,
        unidadeRotulo: true,
      },
    }),
  ]);

  const porInsumo = new Map<string, Item[]>();
  for (const item of itens) {
    const lista = porInsumo.get(item.insumoId);
    if (lista) lista.push(item);
    else porInsumo.set(item.insumoId, [item]);
  }

  let semComparacao = 0;
  const linhas: LinhaDePreco[] = [];
  for (const insumo of insumos) {
    const variacao = variacaoDePreco(
      agruparCompras((porInsumo.get(insumo.id) ?? []).map(comoCompra)),
    );
    if (!variacao) {
      semComparacao += 1;
      continue;
    }
    linhas.push({
      ...variacao,
      insumoId: insumo.id,
      nome: insumo.nome,
      categoria: insumo.categoria,
      unidade: sigla(insumo.unidadeRotulo ?? insumo.unidadeMedida),
    });
  }

  // Primeiro o que mais pesou no bolso, não a maior porcentagem: 40% a mais
  // no orégano importa menos que 5% na mussarela.
  linhas.sort(
    (a, b) =>
      b.impactoCentavos - a.impactoCentavos ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );

  return {
    dias: opcoes.dias,
    linhas,
    semComparacao,
    aMaisCentavos: linhas.reduce(
      (s, l) => s + Math.max(0, l.impactoCentavos),
      0,
    ),
  };
}
