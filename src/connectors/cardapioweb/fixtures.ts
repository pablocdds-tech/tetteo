/**
 * Exemplos sintéticos no formato do contrato oficial de pedidos. Nomes,
 * telefones e endereços são fictícios; servem só aos testes.
 */
export function detalheFicticioCw(
  mudancas: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 9001,
    display_id: 77,
    merchant_id: 101,
    status: "confirmed",
    order_type: "delivery",
    order_timing: "immediate",
    sales_channel: "catalog",
    external_order_id: null,
    delivered_by: "merchant",
    driver_id: null,
    observation: null,
    delivery_fee: 8,
    additional_fee: 0,
    service_fee: 0,
    total: 100,
    created_at: "2026-12-30T19:00:00-03:00",
    updated_at: "2026-12-30T19:05:00-03:00",
    schedule: null,
    customer: { id: 1, name: "Cliente Fictício", phone: "11999990000" },
    delivery_address: {
      street: "Rua Exemplo",
      number: "10",
      neighborhood: "Centro",
      complement: null,
      reference: null,
      postal_code: "01001000",
      city: "São Paulo",
      state: "SP",
      latitude: "-23.55",
      longitude: "-46.63",
    },
    items: [pizzaMeioAMeio()],
    discounts: [],
    payments: [
      {
        total: 100,
        payment_method: "pix",
        payment_type: "online",
        status: "paid",
        change_for: null,
        payment_fee: 0,
        card_brand: null,
      },
    ],
    ...mudancas,
  };
}

/** Uma pizza grande, dois sabores e borda recheada: um item, três opções. */
export function pizzaMeioAMeio() {
  return {
    item_id: 3003,
    order_item_id: 501,
    external_code: "PIZZA-G",
    name: "Pizza grande",
    quantity: 1,
    unit_price: 0,
    total_price: 92,
    kind: "regular_item",
    status: "active",
    observation: "Sem cebola",
    options: [
      {
        option_id: 11,
        name: "Calabresa",
        quantity: 1,
        unit_price: 40,
        option_group_id: 7,
        option_group_name: "Sabores",
        option_group_total_selected_options: 2,
      },
      {
        option_id: 12,
        name: "Quatro queijos",
        quantity: 1,
        unit_price: 44,
        option_group_id: 7,
        option_group_name: "Sabores",
        option_group_total_selected_options: 2,
      },
      {
        option_id: 21,
        name: "Borda de catupiry",
        quantity: 1,
        unit_price: 8,
        option_group_id: 8,
        option_group_name: "Borda",
        option_group_total_selected_options: 1,
      },
    ],
    items: [],
  };
}
