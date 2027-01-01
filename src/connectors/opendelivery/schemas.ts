import { z } from "zod";

/**
 * O QUE O TETTEO RECEBE DO APLICATIVO.
 *
 * Confere com rigor só o que é usado. Campo a mais passa (os aplicativos
 * acrescentam os seus) e opcional pode vir ausente ou nulo: o padrão proíbe
 * nulo, mas recusar um pedido por isso seria pior do que tolerar.
 */

/** Identificador que entra em endereço e em chave única: sem barra nem ponto. */
export const idOd = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const data = z.iso.datetime({ offset: true });
const texto = z.string().max(5000);
const opcional = <T extends z.ZodType>(tipo: T) => tipo.nullish();
const numero = z.number().finite();
const preco = z.looseObject({
  value: numero.min(0).max(10_000_000),
  currency: z.string().max(10),
});

export const esquemaEventoOd = z.looseObject({
  eventId: idOd,
  // Tipo desconhecido não é erro: o trabalhador marca como ignorado.
  eventType: z.string().regex(/^[A-Z_]{1,60}$/),
  orderId: idOd,
  createdAt: data,
  orderURL: opcional(z.string().max(2000)),
  sourceAppId: opcional(z.string().max(100)),
});
export type EventoOd = z.infer<typeof esquemaEventoOd>;

const opcaoDoItem = z.looseObject({
  name: texto,
  externalCode: opcional(texto),
  unit: opcional(z.string().max(10)),
  quantity: numero,
  unitPrice: opcional(preco),
  totalPrice: opcional(preco),
});
const item = z.looseObject({
  name: texto,
  externalCode: opcional(texto),
  unit: opcional(z.string().max(10)),
  quantity: numero,
  specialInstructions: opcional(texto),
  unitPrice: opcional(preco),
  totalPrice: opcional(preco),
  options: opcional(z.array(opcaoDoItem).max(200)),
});
const endereco = z.looseObject({
  country: opcional(z.string().max(10)),
  state: texto,
  city: texto,
  district: texto,
  street: texto,
  number: texto,
  complement: opcional(texto),
  reference: opcional(texto),
  postalCode: texto,
});

export const esquemaPedidoOd = z.looseObject({
  id: idOd,
  type: z.enum(["DELIVERY", "TAKEOUT", "INDOOR"]),
  displayId: z.string().min(1).max(100),
  createdAt: data,
  orderTiming: z.string().max(30),
  preparationStartDateTime: opcional(data),
  merchant: z.looseObject({ id: z.string().min(1).max(100), name: texto }),
  items: z.array(item).min(1).max(500),
  otherFees: opcional(
    z
      .array(
        z.looseObject({
          name: opcional(texto),
          type: z.string().max(40),
          receivedBy: opcional(z.string().max(40)),
          price: preco,
        }),
      )
      .max(50),
  ),
  total: z.looseObject({
    itemsPrice: preco,
    otherFees: preco,
    discount: preco,
    orderAmount: preco,
  }),
  payments: z.looseObject({
    prepaid: numero.min(0).max(10_000_000),
    pending: numero.min(0).max(10_000_000),
    methods: z
      .array(
        z.looseObject({
          value: numero.min(0).max(10_000_000),
          currency: opcional(z.string().max(10)),
          type: z.string().max(20),
          method: z.string().max(40),
          changeFor: opcional(numero.min(0).max(10_000_000)),
        }),
      )
      .max(20),
  }),
  customer: opcional(
    z.looseObject({
      name: opcional(texto),
      phone: opcional(z.looseObject({ number: opcional(texto) })),
    }),
  ),
  schedule: opcional(
    z.looseObject({
      scheduledDateTimeStart: data,
      scheduledDateTimeEnd: opcional(data),
    }),
  ),
  delivery: opcional(
    z.looseObject({
      deliveredBy: opcional(z.string().max(40)),
      deliveryAddress: endereco,
      estimatedDeliveryDateTime: opcional(z.string().max(60)),
    }),
  ),
  takeout: opcional(
    z.looseObject({ takeoutDateTime: opcional(z.string().max(60)) }),
  ),
  sendDelivered: opcional(z.boolean()),
  extraInfo: opcional(texto),
});
export type PedidoOd = z.infer<typeof esquemaPedidoOd>;

export const esquemaTokenOd = z.looseObject({
  access_token: z.string().min(1).max(16_000),
  token_type: opcional(z.string().max(40)),
  expires_in: opcional(z.number().positive().max(31_536_000)),
});
