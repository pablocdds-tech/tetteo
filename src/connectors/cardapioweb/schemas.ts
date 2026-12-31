import { z } from "zod";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const texto = z.string().max(300);
const data = z.iso.datetime({ offset: true });
export const tokensCw = z.object({
  access_token: z.string().min(1).max(16000),
  token_type: z.string().refine((v) => v.toLowerCase() === "bearer"),
  expires_in: z.number().int().positive().max(31_536_000),
  refresh_token: z.string().min(1).max(16000).optional(),
  scope: z.string().max(2000),
});
export const lojaCw = z.object({ id, name: texto.min(1) });
export const pedidoCw = z.object({
  id,
  status: texto.min(1),
  order_type: texto,
  sales_channel: texto,
  created_at: data,
  updated_at: data,
});
export const pedidosCw = z
  .array(pedidoCw)
  .max(10000)
  .transform((pedidos) => {
    const unicos = new Map<number, z.infer<typeof pedidoCw>>();
    for (const pedido of pedidos) {
      const anterior = unicos.get(pedido.id);
      if (
        !anterior ||
        Date.parse(pedido.updated_at) >= Date.parse(anterior.updated_at)
      )
        unicos.set(pedido.id, pedido);
    }
    return [...unicos.values()].sort(
      (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  });
// Valores monetários viram centavos sem somar números de ponto flutuante.
export const centavosCw = z
  .number()
  .finite()
  .nonnegative()
  .max(1_000_000_000)
  .transform((valor, ctx) => {
    const texto = String(valor);
    if (!/^\d+(?:\.\d{1,2})?$/.test(texto)) {
      ctx.addIssue({ code: "custom", message: "Valor monetário inválido." });
      return z.NEVER;
    }
    const [inteiro, fracao = ""] = texto.split(".");
    return Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  });
const opcao = z.object({ id, name: texto, status: texto, price: centavosCw });
const grupo = z.object({
  id,
  name: texto,
  status: texto,
  choice_type: texto,
  price_calculation_type: texto,
  minimum_quantity: z.number().int().nonnegative(),
  maximum_quantity: z.number().int().nonnegative(),
  options: z.array(opcao).max(5000),
});
const etapa = z.object({
  id,
  name: texto,
  price: centavosCw,
  remove_add_on_prices: z.boolean(),
  combo_step_items: z
    .array(z.object({ item_id: id, additional_price: centavosCw }))
    .max(5000),
});
const item = z.object({
  id,
  name: texto,
  status: texto,
  price: centavosCw,
  kind: texto,
  external_code: texto.nullish(),
  promotional_price_active: z.boolean(),
  promotional_price: centavosCw.nullish(),
  option_groups: z.array(grupo).max(1000),
  combo_steps: z.array(etapa).max(1000),
});
export const catalogoCw = z.object({
  categories: z
    .array(
      z.object({
        id,
        name: texto,
        status: texto,
        items: z.array(item).max(10000),
      }),
    )
    .max(2000),
});
export type PedidosCw = z.output<typeof pedidosCw>;
export type CatalogoCw = z.output<typeof catalogoCw>;

const opcaoPedidoCw = z.object({
  option_id: id.nullish(),
  external_code: texto.nullish(),
  option_group_id: id.nullish(),
  option_group_total_selected_options: z.number().int().nonnegative().nullish(),
  name: texto,
  quantity: z.number().nonnegative().max(10000),
  option_group_name: texto.nullish(),
  unit_price: centavosCw.optional(),
  total_price: centavosCw.optional(),
});
const linhaPedidoCw = z.object({
  // Item lançado sem vínculo com o catálogo chega com item_id nulo.
  item_id: id.nullish(),
  order_item_id: id.nullish(),
  external_code: texto.nullish(),
  kind: texto.nullish(),
  name: texto,
  quantity: z.number().nonnegative().max(10000),
  unit_price: centavosCw,
  total_price: centavosCw,
  status: texto.optional(),
  observation: z.string().max(1000).nullish(),
  options: z.array(opcaoPedidoCw).max(1000).default([]),
});
const linhaComboCw = linhaPedidoCw.extend({
  items: z.array(linhaPedidoCw).max(1000).default([]),
});
export const detalhePedidoCw = pedidoCw
  .extend({
    merchant_id: id,
    display_id: z.union([texto, z.number().int()]).nullish(),
    order_timing: texto.nullish(),
    external_order_id: texto.nullish(),
    external_display_id: texto.nullish(),
    customer_origin: texto.nullish(),
    delivered_by: texto.nullish(),
    driver_id: id.nullish(),
    driver_fee: centavosCw.nullish(),
    additional_fee: centavosCw.nullish(),
    service_fee: centavosCw.nullish(),
    table_number: texto.nullish(),
    table_type: texto.nullish(),
    discounts: z
      .array(
        z.object({
          kind: texto.nullish(),
          category: texto.nullish(),
          sponsorship: texto.nullish(),
          total: centavosCw,
          coupon_code: texto.nullish(),
          coupon_name: texto.nullish(),
        }),
      )
      .max(100)
      .default([]),
    total: centavosCw,
    observation: z.string().max(1000).nullish(),
    cancellation_reason: z.string().max(1000).nullish(),
    delivery_fee: centavosCw.default(0),
    customer: z.object({ name: texto, phone: texto.nullish() }).nullish(),
    delivery_address: z
      .object({
        street: texto,
        number: texto.nullish(),
        address_block: texto.nullish(),
        address_lot: texto.nullish(),
        neighborhood: texto,
        complement: texto.nullish(),
        reference: z.string().max(1000).nullish(),
        postal_code: texto.nullish(),
        city: texto,
        state: texto,
      })
      .nullish(),
    schedule: z
      .object({
        scheduled_date_time_start: data,
        scheduled_date_time_end: data.optional(),
      })
      .nullish(),
    items: z
      .array(
        linhaComboCw.extend({
          items: z.array(linhaComboCw).max(1000).default([]),
        }),
      )
      .max(1000)
      .default([]),
    payments: z
      .array(
        z.object({
          total: centavosCw,
          payment_method: texto,
          payment_type: texto,
          status: texto,
          change_for: centavosCw.nullish(),
          payment_fee: centavosCw.nullish(),
          card_brand: texto.nullish(),
        }),
      )
      .max(100)
      .default([]),
  })
  .superRefine((pedido, ctx) => {
    if (pedido.status === "scheduled_confirmed" && !pedido.schedule)
      ctx.addIssue({
        code: "custom",
        path: ["schedule"],
        message: "Pedido agendado sem horário na origem.",
      });
  });
export const eventoWebhookCw = z.object({
  event_id: z.string().min(1).max(128),
  event_type: z.enum(["ORDER_CREATED", "ORDER_STATUS_UPDATED"]),
  merchant_id: id,
  order_id: id,
  order_status: texto.min(1),
  created_at: data,
});
export type EventoWebhookCw = z.infer<typeof eventoWebhookCw>;

export type DetalhePedidoCw = z.output<typeof detalhePedidoCw>;

export const metodosPagamentoCw = z
  .array(
    z.object({
      id,
      name: texto.min(1),
      kind: texto,
      brands: z
        .array(z.object({ id, name: texto }))
        .max(200)
        .default([]),
    }),
  )
  .max(500);
export type MetodosPagamentoCw = z.output<typeof metodosPagamentoCw>;

export const entregadoresCw = z.object({
  data: z.array(z.object({ id, name: texto.min(1), status: texto })).max(1000),
  meta: z.object({
    page: z.number().int().positive(),
    total_pages: z.number().int().nonnegative(),
  }),
});

/** O contexto devolve o id da loja como texto ou número; comparamos como texto. */
export const contextoIdentidadeCw = z.object({
  company: z.object({
    id: z.union([z.string().min(1).max(64), z.number().int().positive()]),
    name: texto.min(1),
  }),
  scopes: z.array(z.string().max(64)).max(64),
});

export const historicoCw = z.object({
  orders: z.array(pedidoCw).max(100),
  pagination: z.object({
    current_page: z.number().int().positive(),
    total_pages: z.number().int().nonnegative(),
    total_orders: z.number().int().nonnegative(),
  }),
});
export type HistoricoCw = z.output<typeof historicoCw>;

export const pedidoCriadoCw = z.object({
  id,
  status: texto.min(1),
  created_at: data,
  updated_at: data,
});
