import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emCustoExato, emMilesimos, multiplicarPorFator } from "@/lib/exato";
import { sigla } from "@/lib/unidades";
import { db } from "@/server/db";

import {
  consumoDoMovimento,
  diasMedidos,
  JANELAS_DE_CONSUMO,
  PADROES_DE_COMPRA,
  sugerirCompra,
  type SugestaoDeCompra,
} from "../schemas/sugestao-de-compra";

import { exigirUnidade } from "./contagens";

/**
 * A SUGESTÃO DE COMPRA DA LOJA.
 *
 * Junta o que a conta precisa — o consumo medido nos movimentos, o saldo das
 * posições, o mínimo do cadastro, os parâmetros e a embalagem de compra — e
 * entrega uma linha por insumo, com a memória. A conta em si é
 * `sugerirCompra` (`schemas/sugestao-de-compra.ts`), pura e testada.
 *
 * O saldo é a SOMA dos lugares da loja: quem compra pergunta "quanto tem na
 * loja", não "quanto tem na geladeira da frente".
 *
 * Nada aqui grava pedido, fala com fornecedor ou cria requisição: a tela
 * monta uma lista e a pessoa decide o que fazer com ela.
 */

export type LinhaDaSugestao = SugestaoDeCompra & {
  insumoId: string;
  nome: string;
  categoria: string | null;
  /** A sigla da unidade de contagem: "kg", "un". */
  unidade: string;
  saldoMilesimos: number | null;
  minimoMilesimos: number | null;
  prazoEntregaDias: number;
  coberturaDias: number;
  /** Os dois vieram do cadastro do insumo nesta loja, e não do padrão. */
  parametrosProprios: { prazo: boolean; cobertura: boolean };
  embalagem: { nome: string; milesimos: number } | null;
  /** Por quantos dias o consumo foi medido. */
  diasMedidos: number;
  /**
   * Entrou por PRODUÇÃO na janela: é feito na casa (carne preparada, massa).
   * O que falta dele talvez se resolva produzindo, não comprando — a tela
   * avisa e não o põe na lista sozinha.
   */
  produzidoNaLoja: boolean;
  /**
   * O último custo de compra (ou o médio), em 4 casas, para estimar quanto a
   * lista vai custar. Só sai do servidor para quem tem `estoque.custos`;
   * `null` para os demais e para insumo sem custo.
   */
  custoUnitarioExato: number | null;
};

export type SugestoesDeCompra = {
  janelaDias: number;
  linhas: LinhaDaSugestao[];
  resumo: {
    comprar: number;
    semHistorico: number;
    semSaldo: number;
    suficiente: number;
  };
};

const PESO = { COMPRAR: 0, SEM_HISTORICO: 1, SEM_SALDO: 2, SUFICIENTE: 3 };

/** A janela pedida, se for uma das oferecidas; senão, o padrão. */
export function janelaValida(pedida: string | number | undefined) {
  const numero = Number(pedida);
  return (JANELAS_DE_CONSUMO as readonly number[]).includes(numero)
    ? numero
    : PADROES_DE_COMPRA.janelaDias;
}

export async function sugestoesDeCompra(
  contexto: ContextoSessao,
  opcoes: { janelaDias?: number; agora?: Date } = {},
): Promise<SugestoesDeCompra> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const verCustos = pode(contexto, "estoque.custos");
  const agora = opcoes.agora ?? new Date();
  const janelaDias = janelaValida(opcoes.janelaDias);
  const desde = new Date(agora.getTime() - janelaDias * 86_400_000);

  const [insumos, posicoes, parametros, movimentos, primeiros, produzidos] =
    await Promise.all([
      db.insumo.findMany({
        where: {
          organizacaoId: contexto.organizacao.id,
          excluidoEm: null,
          ativo: true,
        },
        select: {
          id: true,
          nome: true,
          categoria: true,
          unidadeMedida: true,
          unidadeRotulo: true,
          estoqueMinimo: true,
          custoMedio: true,
          custoUltimo: true,
          embalagens: {
            where: { ativo: true, usoNaCompra: true },
            select: { nome: true, fator: true, padrao: true, ordem: true },
            orderBy: [{ padrao: "desc" }, { ordem: "asc" }, { nome: "asc" }],
          },
        },
        orderBy: { nome: "asc" },
      }),
      db.posicaoEstoque.findMany({
        where: { unidadeId: unidade.id },
        select: { insumoId: true, quantidade: true },
      }),
      db.parametroDeCompra.findMany({
        where: { unidadeId: unidade.id },
        select: {
          insumoId: true,
          prazoEntregaDias: true,
          coberturaDias: true,
        },
      }),
      db.movimentoEstoque.findMany({
        where: {
          unidadeId: unidade.id,
          ocorridoEm: { gte: desde, lte: agora },
          tipo: {
            in: [
              "VENDA",
              "ESTORNO_VENDA",
              "PERDA",
              "QUEBRA",
              "CONSUMO_INTERNO",
              "DOACAO",
              "PRODUCAO_CONSUMO",
              "AJUSTE",
            ],
          },
        },
        select: { insumoId: true, tipo: true, quantidade: true, motivo: true },
      }),
      // O primeiro movimento de cada insumo nesta loja, de qualquer tipo:
      // diz há quanto tempo o sistema acompanha o produto.
      db.movimentoEstoque.groupBy({
        by: ["insumoId"],
        where: { unidadeId: unidade.id },
        _min: { ocorridoEm: true },
      }),
      db.movimentoEstoque.findMany({
        where: {
          unidadeId: unidade.id,
          tipo: "PRODUCAO_ENTRADA",
          ocorridoEm: { gte: desde, lte: agora },
        },
        select: { insumoId: true },
        distinct: ["insumoId"],
      }),
    ]);
  const feitosNaCasa = new Set(produzidos.map((p) => p.insumoId));

  const saldo = new Map<string, number>();
  for (const p of posicoes) {
    saldo.set(
      p.insumoId,
      (saldo.get(p.insumoId) ?? 0) + emMilesimos(p.quantidade),
    );
  }
  const consumido = new Map<string, number>();
  for (const m of movimentos) {
    consumido.set(
      m.insumoId,
      (consumido.get(m.insumoId) ?? 0) +
        consumoDoMovimento({
          tipo: m.tipo,
          milesimos: emMilesimos(m.quantidade),
          motivo: m.motivo,
        }),
    );
  }
  const parametroDe = new Map(parametros.map((p) => [p.insumoId, p]));
  const primeiroDe = new Map(
    primeiros.map((p) => [p.insumoId, p._min.ocorridoEm]),
  );

  const linhas = insumos.map((insumo): LinhaDaSugestao => {
    const un = sigla(insumo.unidadeRotulo ?? insumo.unidadeMedida);
    const parametro = parametroDe.get(insumo.id);
    const prazoEntregaDias =
      parametro?.prazoEntregaDias ?? PADROES_DE_COMPRA.prazoEntregaDias;
    const coberturaDias =
      parametro?.coberturaDias ?? PADROES_DE_COMPRA.coberturaDias;

    // A embalagem de compra: a marcada como padrão; sem padrão, a primeira
    // pela ordem. A unidade-base (fator 1) não é embalagem.
    const escolhida = insumo.embalagens.find(
      (e) => emCustoExato(e.fator) !== 10_000,
    );
    const embalagem = escolhida
      ? {
          nome: escolhida.nome,
          milesimos: multiplicarPorFator(1000, emCustoExato(escolhida.fator)),
        }
      : null;

    const minimo = emMilesimos(insumo.estoqueMinimo);
    const medidos = diasMedidos(
      janelaDias,
      primeiroDe.get(insumo.id) ?? null,
      agora,
    );
    const saldoMilesimos = saldo.get(insumo.id) ?? null;
    const minimoMilesimos = minimo > 0 ? minimo : null;

    const sugestao = sugerirCompra({
      unidade: un,
      consumidoMilesimos: consumido.get(insumo.id) ?? null,
      diasMedidos: medidos,
      janelaDias,
      saldoMilesimos,
      minimoMilesimos,
      prazoEntregaDias,
      coberturaDias,
      embalagem,
    });

    const custo =
      emCustoExato(insumo.custoUltimo) || emCustoExato(insumo.custoMedio);

    const produzidoNaLoja = feitosNaCasa.has(insumo.id);

    return {
      ...sugestao,
      avisos:
        produzidoNaLoja && sugestao.situacao === "COMPRAR"
          ? [
              ...sugestao.avisos,
              "Este insumo é produzido na loja (entrou por produção neste período). Talvez o que falte seja produzir, não comprar — por isso ele não entra na lista sozinho.",
            ]
          : sugestao.avisos,
      produzidoNaLoja,
      insumoId: insumo.id,
      nome: insumo.nome,
      categoria: insumo.categoria,
      unidade: un,
      saldoMilesimos,
      minimoMilesimos,
      prazoEntregaDias,
      coberturaDias,
      parametrosProprios: {
        prazo: parametro?.prazoEntregaDias != null,
        cobertura: parametro?.coberturaDias != null,
      },
      embalagem,
      diasMedidos: medidos,
      custoUnitarioExato: verCustos && custo > 0 ? custo : null,
    };
  });

  linhas.sort(
    (a, b) =>
      PESO[a.situacao] - PESO[b.situacao] ||
      // O que é feito na casa vai para o fim do grupo: quase nunca é compra.
      Number(a.produzidoNaLoja) - Number(b.produzidoNaLoja) ||
      // Dentro de "comprar", o que acaba primeiro vem primeiro.
      (a.diasDeEstoque ?? 9_999) - (b.diasDeEstoque ?? 9_999) ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );

  const contar = (situacao: LinhaDaSugestao["situacao"]) =>
    linhas.filter((l) => l.situacao === situacao).length;

  return {
    janelaDias,
    linhas,
    resumo: {
      comprar: contar("COMPRAR"),
      semHistorico: contar("SEM_HISTORICO"),
      semSaldo: contar("SEM_SALDO"),
      suficiente: contar("SUFICIENTE"),
    },
  };
}

export type ParametrosDeCompraDoInsumo = {
  prazoEntregaDias: number | null;
  coberturaDias: number | null;
};

/** O que está cadastrado para este insumo nesta loja. `null` = usa o padrão. */
export async function parametrosDeCompraDoInsumo(
  contexto: ContextoSessao,
  insumoId: string,
): Promise<ParametrosDeCompraDoInsumo> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const parametro = await db.parametroDeCompra.findUnique({
    where: { unidadeId_insumoId: { unidadeId: unidade.id, insumoId } },
    select: { prazoEntregaDias: true, coberturaDias: true },
  });
  return {
    prazoEntregaDias: parametro?.prazoEntregaDias ?? null,
    coberturaDias: parametro?.coberturaDias ?? null,
  };
}

/**
 * Grava o prazo de entrega e a cobertura de um insumo NESTA loja.
 *
 * `null` num campo devolve aquele campo ao padrão; os dois nulos apagam a
 * linha. Exige `estoque.lancar` — quem dá entrada na nota é quem sabe quanto
 * o fornecedor demora.
 */
export async function salvarParametrosDeCompra(
  contexto: ContextoSessao,
  insumoId: string,
  dados: ParametrosDeCompraDoInsumo,
) {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("definir prazo de entrega e cobertura");
  }
  const unidade = exigirUnidade(contexto);

  for (const [rotulo, valor] of [
    ["O prazo de entrega", dados.prazoEntregaDias],
    ["A cobertura", dados.coberturaDias],
  ] as const) {
    if (valor === null) continue;
    if (!Number.isInteger(valor) || valor < 0 || valor > 365) {
      throw new Error(`${rotulo} precisa ser um número de dias de 0 a 365.`);
    }
  }
  if (dados.coberturaDias === 0 && dados.prazoEntregaDias === 0) {
    throw new Error(
      "Prazo e cobertura zerados fariam a sugestão ser sempre nenhuma. Deixe em branco para usar o padrão.",
    );
  }

  const insumo = await db.insumo.findFirst({
    where: {
      id: insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!insumo) throw new Error("Insumo não encontrado.");

  const onde = { unidadeId_insumoId: { unidadeId: unidade.id, insumoId } };
  if (dados.prazoEntregaDias === null && dados.coberturaDias === null) {
    // A linha também guarda o estoque máximo: voltar ao padrão aqui não pode
    // apagá-lo. Ela só some quando não sobra nada nela.
    await db.$transaction([
      db.parametroDeCompra.deleteMany({
        where: { unidadeId: unidade.id, insumoId, estoqueMaximo: null },
      }),
      db.parametroDeCompra.updateMany({
        where: { unidadeId: unidade.id, insumoId },
        data: { ...dados, atualizadoPorId: contexto.usuario.id },
      }),
    ]);
    return;
  }
  await db.parametroDeCompra.upsert({
    where: onde,
    update: { ...dados, atualizadoPorId: contexto.usuario.id },
    create: {
      unidadeId: unidade.id,
      insumoId,
      ...dados,
      atualizadoPorId: contexto.usuario.id,
    },
  });
}
