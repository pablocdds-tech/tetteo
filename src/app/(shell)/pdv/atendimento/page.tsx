import { notFound, redirect } from "next/navigation";
import { Atendimentos } from "@/app/(shell)/assistente/_atendimento/atendimentos";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { CrmProvider } from "@/modules/crm/client/context";
import { VirtualAccountProvider } from "@/modules/crm/client/virtual-channel-context";
import styles from "@/modules/crm/components/shell.module.css";
import { dadosNovoPedido } from "../_novo-pedido/dados";

export const metadata = { title: "Atendimento | PDV" };

/**
 * O MESMO atendimento da Severina, dentro da ferramenta que a equipe já usa.
 *
 * Só os números compartilhados: o particular de alguém não aparece aqui nem
 * para o dono dele, porque esta tela fica aberta no balcão.
 */
export default async function PaginaAtendimentoPdv() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "pdv.ver") || !pode(contexto, "crm.ver")) notFound();
  if (!contexto.unidadeAtiva) return null;
  const { unidadeAtiva } = contexto;
  const pedido = pode(contexto, "pdv.vender")
    ? await dadosNovoPedido(contexto, unidadeAtiva)
    : undefined;
  return (
    <CrmProvider
      key={unidadeAtiva.id}
      storeId={unidadeAtiva.id}
      stores={[{ id: unidadeAtiva.id, name: unidadeAtiva.nome }]}
      permissions={[...contexto.permissoes]}
      manager={pode(contexto, "crm.gerenciar")}
    >
      <VirtualAccountProvider sharedOnly>
        <div className={styles.shell}>
          <Atendimentos counter pedido={pedido} />
        </div>
      </VirtualAccountProvider>
    </CrmProvider>
  );
}
