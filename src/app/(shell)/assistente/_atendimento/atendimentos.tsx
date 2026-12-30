"use client";

import VirtualInbox from "@/modules/crm/components/virtual-inbox";
import { EnderecosCliente } from "@/modules/pdv/components/enderecos-cliente";

/** App costura: a conversa é do CRM; a janela de endereços é a mesma do PDV. */
export function Atendimentos({
  escalations = false,
  counter = false,
  podeLancar = false,
}: {
  escalations?: boolean;
  /** Dentro do PDV: só o necessário para atender no balcão. */
  counter?: boolean;
  podeLancar?: boolean;
}) {
  return (
    <VirtualInbox
      escalations={escalations}
      counter={counter}
      orderHref={
        podeLancar
          ? (customerId) =>
              `/pdv/novo-pedido?cliente=${encodeURIComponent(customerId)}`
          : undefined
      }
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
