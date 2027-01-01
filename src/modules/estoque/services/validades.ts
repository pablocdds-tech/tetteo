import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emCustoExato, emMilesimos, valorDaQuantidade } from "@/lib/exato";
import { sigla } from "@/lib/unidades";
import { db } from "@/server/db";

import {
  classificarValidade,
  dataDoDia,
  diaDaData,
  hojeNaLoja,
  lerDia,
  type SituacaoDaValidade,
  type Validade,
} from "../schemas/validade";

import { exigirUnidade } from "./contagens";
import { fusoDaUnidade } from "./fuso";

/**
 * A VALIDADE — os lotes com data.
 *
 * O cadastro do insumo não guarda vencimento (e nem poderia: a data é da
 * MERCADORIA que chegou, não do produto). Cada lote aqui é "tanto deste
 * insumo vence em tal dia", anotado na entrada da nota ou à mão.
 *
 * ---------------------------------------------------------------------------
 * O LOTE É UM AVISO, NÃO UM SALDO.
 *
 * O saldo é a posição; o lote não soma nem subtrai nada. "Dar baixa" só
 * marca o lote como resolvido — foi usado, vendido ou descartado — e ele sai
 * da lista. O que foi para o lixo se registra como PERDA, pela tela de
 * perdas, que é quem baixa o estoque e conta no CMV. Se a baixa do lote
 * também baixasse o saldo, o descarte registrado pelos dois caminhos sairia
 * do estoque duas vezes.
 *
 * Consequência honesta: o sistema não sabe se o lote já foi consumido. Um
 * lote fica na lista até alguém dar baixa.
 * ---------------------------------------------------------------------------
 */

export type LoteNaTela = {
  id: string;
  insumoId: string;
  insumo: string;
  unidade: string;
  milesimos: number;
  localId: string | null;
  local: string | null;
  /** "2027-01-12" */
  venceEm: string;
  validade: Validade;
  observacao: string | null;
  nota: { id: string; numero: string | null; fornecedor: string } | null;
  /** Pelo custo médio. `null` para quem não tem `estoque.custos` ou sem custo. */
  valorCentavos: number | null;
};

export type ValidadesDaLoja = {
  hoje: string;
  vencidos: LoteNaTela[];
  vencendo: LoteNaTela[];
  depois: LoteNaTela[];
  /** Soma dos vencidos e dos que vencem em 7 dias. `null` sem permissão. */
  valorVencido: number | null;
  valorVencendo: number | null;
};

async function lotesAbertos(
  contexto: ContextoSessao,
  agora: Date,
): Promise<{ hoje: string; lotes: LoteNaTela[] }> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const verCustos = pode(contexto, "estoque.custos");
  const hoje = hojeNaLoja(agora, await fusoDaUnidade(unidade.id));

  const lotes = await db.loteDeValidade.findMany({
    where: { unidadeId: unidade.id, baixadoEm: null },
    orderBy: [{ venceEm: "asc" }, { criadoEm: "asc" }],
    include: {
      local: { select: { nome: true } },
      nota: {
        select: {
          id: true,
          numero: true,
          fornecedor: { select: { nome: true } },
        },
      },
    },
  });
  if (lotes.length === 0) return { hoje, lotes: [] };

  // O insumo não tem relação do Prisma com o lote (o cadastro é do
  // Cardápio): os nomes vêm numa segunda consulta, presa à organização.
  const insumos = new Map(
    (
      await db.insumo.findMany({
        where: {
          id: { in: [...new Set(lotes.map((l) => l.insumoId))] },
          organizacaoId: contexto.organizacao.id,
        },
        select: {
          id: true,
          nome: true,
          unidadeMedida: true,
          unidadeRotulo: true,
          custoMedio: true,
        },
      })
    ).map((i) => [i.id, i]),
  );

  return {
    hoje,
    lotes: lotes.flatMap((lote): LoteNaTela[] => {
      const insumo = insumos.get(lote.insumoId);
      if (!insumo) return [];
      const venceEm = diaDaData(lote.venceEm);
      const milesimos = emMilesimos(lote.quantidade);
      const custo = emCustoExato(insumo.custoMedio);
      return [
        {
          id: lote.id,
          insumoId: lote.insumoId,
          insumo: insumo.nome,
          unidade: sigla(insumo.unidadeRotulo ?? insumo.unidadeMedida),
          milesimos,
          localId: lote.localId,
          local: lote.local?.nome ?? null,
          venceEm,
          validade: classificarValidade(venceEm, hoje),
          observacao: lote.observacao,
          nota: lote.nota
            ? {
                id: lote.nota.id,
                numero: lote.nota.numero,
                fornecedor: lote.nota.fornecedor.nome,
              }
            : null,
          valorCentavos:
            verCustos && custo > 0 ? valorDaQuantidade(milesimos, custo) : null,
        },
      ];
    }),
  };
}

const daSituacao = (lotes: LoteNaTela[], situacao: SituacaoDaValidade) =>
  lotes.filter((l) => l.validade.situacao === situacao);

const somar = (lotes: LoteNaTela[], verCustos: boolean) =>
  verCustos ? lotes.reduce((s, l) => s + (l.valorCentavos ?? 0), 0) : null;

/** A tela de validades: vencidos, vencendo em 7 dias, depois. */
export async function listarValidades(
  contexto: ContextoSessao,
  agora: Date = new Date(),
): Promise<ValidadesDaLoja> {
  const { hoje, lotes } = await lotesAbertos(contexto, agora);
  const verCustos = pode(contexto, "estoque.custos");
  const vencidos = daSituacao(lotes, "VENCIDO");
  const vencendo = daSituacao(lotes, "VENCENDO");
  return {
    hoje,
    vencidos,
    vencendo,
    depois: daSituacao(lotes, "DEPOIS"),
    valorVencido: somar(vencidos, verCustos),
    valorVencendo: somar(vencendo, verCustos),
  };
}

export type ResumoDeValidades = {
  vencidos: number;
  vencendo: number;
  /** Lotes com data mais distante — para a tela saber que ALGO é controlado. */
  depois: number;
  /** Os mais urgentes: vencidos primeiro, depois os que vencem antes. */
  itens: {
    id: string;
    insumo: string;
    quantidade: number;
    unidade: string;
    texto: string;
    vencido: boolean;
  }[];
};

/** O bloco "Vencendo" da visão geral. */
export async function resumoDeValidades(
  contexto: ContextoSessao,
  agora: Date = new Date(),
): Promise<ResumoDeValidades> {
  const { lotes } = await lotesAbertos(contexto, agora);
  const urgentes = lotes.filter((l) => l.validade.situacao !== "DEPOIS");
  return {
    vencidos: daSituacao(lotes, "VENCIDO").length,
    vencendo: daSituacao(lotes, "VENCENDO").length,
    depois: daSituacao(lotes, "DEPOIS").length,
    itens: urgentes.slice(0, 5).map((l) => ({
      id: l.id,
      insumo: l.insumo,
      quantidade: l.milesimos,
      unidade: l.unidade,
      texto: l.validade.texto,
      vencido: l.validade.situacao === "VENCIDO",
    })),
  };
}

function exigirRegistro(contexto: ContextoSessao) {
  // Quem conta a prateleira e quem lança a nota são os dois que veem a data
  // impressa na embalagem.
  if (!pode(contexto, "estoque.contar") && !pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("registrar validades");
  }
}

export type DadosDoLote = {
  insumoId: string;
  localId: string | null;
  milesimos: number;
  /** "AAAA-MM-DD" */
  venceEm: string;
  observacao: string | null;
};

/** Anota um lote à mão: "6 kg de mussarela vencem dia 12". */
export async function registrarLote(
  contexto: ContextoSessao,
  dados: DadosDoLote,
) {
  exigirRegistro(contexto);
  const unidade = exigirUnidade(contexto);

  const venceEm = lerDia(dados.venceEm);
  if (!venceEm) throw new Error("Informe a data de vencimento.");
  if (!Number.isInteger(dados.milesimos) || dados.milesimos <= 0) {
    throw new Error("Informe a quantidade do lote.");
  }

  const insumo = await db.insumo.findFirst({
    where: {
      id: dados.insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!insumo) throw new Error("Insumo não encontrado.");

  if (dados.localId) {
    const local = await db.localEstoque.count({
      where: { id: dados.localId, unidadeId: unidade.id, ativo: true },
    });
    if (!local)
      throw new Error("Lugar de estoque não encontrado nesta unidade.");
  }

  return db.loteDeValidade.create({
    data: {
      unidadeId: unidade.id,
      insumoId: insumo.id,
      localId: dados.localId,
      quantidade: dados.milesimos / 1000,
      venceEm: dataDoDia(venceEm),
      observacao: dados.observacao?.trim() || null,
      registradoPorId: contexto.usuario.id,
    },
    select: { id: true },
  });
}

export const MOTIVOS_DE_BAIXA = {
  USADO: "Usado ou vendido",
  DESCARTADO: "Descartado",
  ERRO: "Lançado por engano",
} as const;
export type MotivoDeBaixa = keyof typeof MOTIVOS_DE_BAIXA;

/**
 * Dá baixa num lote: marca como resolvido e tira da lista.
 *
 * NÃO mexe no estoque — ver o cabeçalho. Repetir a baixa não faz nada: o
 * segundo toque encontra o lote já baixado.
 */
export async function baixarLote(
  contexto: ContextoSessao,
  id: string,
  motivo: MotivoDeBaixa,
) {
  exigirRegistro(contexto);
  const unidade = exigirUnidade(contexto);
  if (!(motivo in MOTIVOS_DE_BAIXA))
    throw new Error("Motivo da baixa inválido.");

  const lote = await db.loteDeValidade.findFirst({
    where: { id, unidadeId: unidade.id },
    select: { id: true, baixadoEm: true },
  });
  if (!lote) throw new Error("Lote não encontrado.");
  if (lote.baixadoEm) return { repetida: true };

  const { count } = await db.loteDeValidade.updateMany({
    where: { id, unidadeId: unidade.id, baixadoEm: null },
    data: {
      baixadoEm: new Date(),
      baixadoPorId: contexto.usuario.id,
      motivoBaixa: MOTIVOS_DE_BAIXA[motivo],
    },
  });
  return { repetida: count === 0 };
}

// ---------------------------------------------------------------------------
// A NOTA DE ENTRADA
// ---------------------------------------------------------------------------

/**
 * Ao LANÇAR a nota, cada item com validade informada vira um lote.
 *
 * Roda dentro da transação do lançamento (`postarNota`): nota lançada e lote
 * nascem juntos, ou nenhum dos dois. Enquanto a nota é rascunho não há lote —
 * mercadoria que ainda não entrou não está vencendo em lugar nenhum.
 */
export async function criarLotesDaNota(
  tx: Prisma.TransactionClient,
  nota: {
    id: string;
    unidadeId: string;
    localDestinoId: string | null;
    itens: {
      id: string;
      insumoId: string;
      quantidade: Prisma.Decimal;
      venceEm: Date | null;
    }[];
  },
  usuarioId: string | null,
) {
  const comValidade = nota.itens.filter((i) => i.venceEm !== null);
  if (comValidade.length === 0) return 0;
  await tx.loteDeValidade.createMany({
    data: comValidade.map((item) => ({
      unidadeId: nota.unidadeId,
      insumoId: item.insumoId,
      localId: nota.localDestinoId,
      quantidade: item.quantidade,
      venceEm: item.venceEm!,
      notaId: nota.id,
      notaItemId: item.id,
      registradoPorId: usuarioId,
    })),
  });
  return comValidade.length;
}

/**
 * Nota cancelada: a mercadoria saiu do saldo, então os lotes dela deixam de
 * avisar. São baixados (não apagados), com o motivo escrito.
 */
export function baixarLotesDaNota(notaId: string, usuarioId: string | null) {
  return db.loteDeValidade.updateMany({
    where: { notaId, baixadoEm: null },
    data: {
      baixadoEm: new Date(),
      baixadoPorId: usuarioId,
      motivoBaixa: "Nota de entrada cancelada",
    },
  });
}
