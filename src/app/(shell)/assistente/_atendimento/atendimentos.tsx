"use client";

import type { ComponentProps } from "react";
import VirtualInbox from "@/modules/crm/components/virtual-inbox";
import { EnderecosCliente } from "@/modules/pdv/components/enderecos-cliente";
import { FrenteDeCaixa } from "@/modules/pdv/components/frente-de-caixa";

/** App costura: a conversa é do CRM; endereços e pedido são os mesmos do PDV. */
export function Atendimentos({
  escalations = false,
  counter = false,
  pedido,
}: {
  escalations?: boolean;
  /** Dentro do PDV: só o necessário para atender no balcão. */
  counter?: boolean;
  /** Só para quem pode vender: a tela de pedido, aberta ao lado da conversa. */
  pedido?: Omit<
    ComponentProps<typeof FrenteDeCaixa>,
    "clienteInicial" | "aoLado"
  >;
}) {
  return (
    <VirtualInbox
      escalations={escalations}
      counter={counter}
      renderOrder={
        pedido &&
        (({ customerId, onClose, onDone }) => (
          <FrenteDeCaixa
            {...pedido}
            clienteInicial={customerId}
            aoLado={{ aoFechar: onClose, aoConcluir: onDone }}
          />
        ))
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
