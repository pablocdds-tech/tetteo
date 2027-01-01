import type { OpenDeliveryConexao, Prisma } from "@prisma/client";
import type {
  PedidoDeAplicativo,
  ResultadoPedidoDeAplicativo,
  SituacaoDaVenda,
} from "@/lib/pedido-aplicativo";
import { db } from "@/server/db";
import type { ClienteOd, TipoDeAcaoOd } from "./client";
import { CONCESSAO_OD_MS, ErroOd } from "./config";
import type { EscopoUnidadeOd } from "./seguranca";

/** O que o PDV oferece ao trabalhador. Quem liga é a camada `_costura`. */
export type PortasOd = {
  aceitar(
    escopo: EscopoUnidadeOd,
    pedido: PedidoDeAplicativo,
  ): Promise<ResultadoPedidoDeAplicativo>;
  situacoes(
    escopo: EscopoUnidadeOd,
    vendaIds: string[],
  ): Promise<SituacaoDaVenda[]>;
};

export const UNIDADE_ATIVA_OD = {
  ativa: true,
  excluidoEm: null,
  organizacao: { ativa: true, excluidoEm: null },
} as const;

/** Erros que param a passagem inteira da conexão, não só um item. */
export const ERROS_DA_CONEXAO_OD = ["concessao", "reautenticar", "limite"];

/** Tudo de que uma passagem precisa sobre a conexão reservada. */
export type PassagemOd = {
  conexao: OpenDeliveryConexao;
  dono: string;
  escopo: EscopoUnidadeOd;
  merchantId: string;
  fusoHorario: string;
  preparoMinutos: number | null;
  cliente: ClienteOd;
  portas: PortasOd;
  /** Falhas que não param a passagem; a primeira vira `ultimoErro`. */
  avisos: string[];
};

/** Filtro de uma linha da conexão desta passagem, sempre com o escopo. */
export const daConexao = (p: PassagemOd) => ({
  conexaoId: p.conexao.id,
  organizacaoId: p.escopo.organizacaoId,
  unidadeId: p.escopo.unidadeId,
});

/**
 * Confere e estica a concessão. Sem ela (a conexão mudou, foi desativada ou
 * outro trabalhador assumiu), a passagem para antes de gravar qualquer coisa.
 */
export async function conferirConcessaoOd(
  tx: Prisma.TransactionClient | typeof db,
  p: PassagemOd,
) {
  const valida = await tx.openDeliveryConexao.updateMany({
    where: {
      id: p.conexao.id,
      organizacaoId: p.escopo.organizacaoId,
      unidadeId: p.escopo.unidadeId,
      ativa: true,
      revisao: p.conexao.revisao,
      concessaoDono: p.dono,
      concessaoAte: { gt: new Date() },
      unidade: UNIDADE_ATIVA_OD,
    },
    data: { concessaoAte: new Date(Date.now() + CONCESSAO_OD_MS) },
  });
  if (!valida.count)
    throw new ErroOd(
      "concessao",
      "O processamento foi interrompido porque a conexão mudou.",
    );
}

/**
 * Põe uma ação na caixa de saída. Já existindo (única por pedido e tipo),
 * fica como está — a não ser com `reabrir`, usado quando a equipe responde de
 * novo a um segundo pedido de cancelamento.
 */
export async function enfileirarOd(
  tx: Prisma.TransactionClient,
  pedido: { id: string; organizacaoId: string; unidadeId: string },
  tipo: TipoDeAcaoOd,
  corpo: Record<string, unknown>,
  opcoes: { ordem?: number; reabrir?: boolean } = {},
) {
  // `now()` é igual para tudo na mesma transação; a ordem precisa ser explícita.
  const criadoEm = new Date(Date.now() + (opcoes.ordem ?? 0));
  const dados = {
    corpo: corpo as Prisma.InputJsonObject,
    estado: "PENDENTE",
    tentativas: 0,
    proximaTentativaEm: criadoEm,
    enviadaEm: null,
    ultimoErro: null,
    criadoEm,
  };
  await tx.openDeliveryAcao.upsert({
    where: { pedidoId_tipo: { pedidoId: pedido.id, tipo } },
    create: {
      organizacaoId: pedido.organizacaoId,
      unidadeId: pedido.unidadeId,
      pedidoId: pedido.id,
      tipo,
      ...dados,
    },
    update: opcoes.reabrir ? dados : {},
  });
}

/** Código curto e sem dado de ninguém, para `ultimoErro`. */
export function codigoDoErroOd(erro: unknown) {
  return erro instanceof ErroOd ? erro.codigo : "interno";
}
