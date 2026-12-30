import "server-only";
import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { listarCarrinhos } from "@/modules/pdv/services/carrinhos";
import { carregarPdv } from "@/modules/pdv/services/pdv";

/** O que a tela de pedido recebe do servidor, na janela dela ou no atendimento. */
export async function dadosNovoPedido(
  contexto: ContextoSessao,
  unidade: { id: string; nome: string },
) {
  const podeVender = pode(contexto, "pdv.vender");
  const podeVerClientes = pode(contexto, "crm.ver");
  const [{ produtos, areasEntrega, caixa }, carrinhos] = await Promise.all([
    carregarPdv(contexto),
    podeVender ? listarCarrinhos(contexto) : Promise.resolve([]),
  ]);
  return {
    // Vendas e caixas anteriores ficam no servidor: o pedido não usa.
    dados: { produtos, areasEntrega, caixa },
    unidade: unidade.nome,
    unidadeId: unidade.id,
    podeVerClientes,
    podeEditarClientes: podeVerClientes && pode(contexto, "crm.editar"),
    podeVender,
    podeDesconto: pode(contexto, "pdv.desconto"),
    podeConfigurar: pode(contexto, "pdv.configurar"),
    carrinhos,
  };
}
