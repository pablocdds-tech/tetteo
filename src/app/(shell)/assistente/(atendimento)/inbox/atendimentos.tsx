"use client";

import VirtualInbox from "@/modules/crm/components/virtual-inbox";
import { EnderecosCliente } from "@/modules/pdv/components/enderecos-cliente";

/** App costura: a conversa é do CRM; a janela de endereços é a mesma do PDV. */
export function Atendimentos({
  escalations = false,
}: {
  escalations?: boolean;
}) {
  return (
    <VirtualInbox
      escalations={escalations}
      renderAddresses={({
        storeId,
        customer,
        editable,
        suggestion,
        onClose,
      }) => (
        <EnderecosCliente
          key={customer.id}
          unidadeId={storeId}
          cliente={customer}
          podeEditar={editable}
          sugestao={suggestion ?? undefined}
          aoFechar={onClose}
        />
      )}
    />
  );
}
