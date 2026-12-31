import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { variantesTelefoneBrasil } from "@/lib/telefone";
import {
  criarClienteAtendimento,
  ErroAtendimento,
} from "@/modules/crm/services/atendimento";
import { crmUser } from "@/modules/crm/services/scope";
import {
  aceitarPedidoOnline,
  contatoDoPedidoOnline,
} from "@/modules/pdv/services/pedidos-online";

/**
 * ACEITAR E CADASTRAR — PDV e CRM.
 *
 * Mora em `app/` porque é a única camada que enxerga os dois Apps. O cadastro
 * é um extra: quem não tem acesso a clientes aceita o pedido do mesmo jeito,
 * e a venda só fica sem o cliente ligado.
 */
export async function aceitarComCadastro(ctx: ContextoSessao, id: string) {
  const clienteId = await cadastroDoCliente(ctx, id);
  return aceitarPedidoOnline(ctx, { id, ...(clienteId ? { clienteId } : {}) });
}

async function cadastroDoCliente(ctx: ContextoSessao, id: string) {
  if (!pode(ctx, "crm.ver") || !pode(ctx, "crm.editar")) return;
  const contato = await contatoDoPedidoOnline(ctx, id);
  if (!contato || !ctx.unidadeAtiva) return;
  try {
    const { cliente } = await criarClienteAtendimento(
      crmUser(ctx),
      {
        storeId: ctx.unidadeAtiva.id,
        chaveUUID: crypto.randomUUID(),
        nome: contato.nome,
        telefone: contato.telefone,
      },
      variantesTelefoneBrasil(`+${contato.telefone}`),
    );
    return cliente.id;
  } catch (erro) {
    // Telefone já cadastrado: a venda usa aquele cliente, com o nome de lá.
    if (erro instanceof ErroAtendimento) return erro.clienteExistente?.id;
    throw erro;
  }
}
