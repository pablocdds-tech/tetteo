import {
  contarPedidosOdDaEquipe,
  listarPedidosOdDaEquipe,
  type PedidoOdDaEquipe,
} from "@/connectors/opendelivery/fila";
import type { SituacaoDaVenda } from "@/lib/pedido-aplicativo";
import { situacoesDasVendas } from "@/modules/pdv/services/pedidos-aplicativo";
import { db } from "@/server/db";

type Escopo = { organizacaoId: string; unidadeId: string };

/** A unidade tem algum aplicativo ligado e ativo? */
export async function temAplicativoLigado({
  organizacaoId,
  unidadeId,
}: Escopo): Promise<boolean> {
  return (
    (await db.openDeliveryConexao.count({
      where: { organizacaoId, unidadeId, ativa: true },
    })) > 0
  );
}

/** Os pedidos de aplicativo que esperam a equipe, com a situação das vendas. */
export async function pedidosDeAplicativoDaEquipe(escopo: Escopo): Promise<{
  pedidos: PedidoOdDaEquipe[];
  situacoes: SituacaoDaVenda[];
}> {
  const pedidos = await listarPedidosOdDaEquipe(escopo);
  const vendas = pedidos.flatMap((p) => (p.vendaId ? [p.vendaId] : []));
  return {
    pedidos,
    situacoes: vendas.length ? await situacoesDasVendas(escopo, vendas) : [],
  };
}

/** Para o aviso sonoro do PDV: quantos esperam e se há aplicativo ligado. */
export async function contarAplicativosDaEquipe(escopo: Escopo) {
  const [esperando, ligado] = await Promise.all([
    contarPedidosOdDaEquipe(escopo),
    temAplicativoLigado(escopo),
  ]);
  return { esperando, ligado };
}
