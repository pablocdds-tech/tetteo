import type { CardapioParaAplicativos } from "@/lib/pedido-aplicativo";
import type { DadosLojaOd } from "./loja";
import type { PedidoOd } from "./schemas";

/**
 * DADOS FICTÍCIOS para os testes e para o simulador. Nada aqui é de cliente
 * ou de loja de verdade.
 */

export const MERCHANT_DE_EXEMPLO =
  "11222333000181-0b54ae5e-6a1c-4f0e-9a3d-2f6c1d9e7b10";

export const dadosDeExemplo: DadosLojaOd = {
  razaoSocial: "Pizzaria Fictícia Ltda",
  descricao: "Pizzas de forno a lenha para os testes.",
  emails: ["contato@exemplo.test"],
  telefoneComercial: "11999990000",
  categorias: ["PIZZA", "ITALIAN"],
  tempoMedioPreparoMinutos: 40,
  ticketMedioCentavos: 8500,
  endereco: {
    logradouro: "Rua das Amostras",
    numero: "100",
    complemento: "",
    bairro: "Centro",
    cidade: "São Paulo",
    uf: "SP",
    cep: "01001000",
    latitude: -23.55052,
    longitude: -46.633308,
  },
};

const dia = (aberto: boolean, abre = "18:00", fecha = "23:00") => ({
  aberto,
  abre,
  fecha,
});

export function cardapioDeExemplo(): CardapioParaAplicativos {
  return {
    loja: {
      nome: "Pizzaria Fictícia",
      whatsapp: "(11) 99999-0000",
      aceitaEntrega: true,
      aceitaRetirada: true,
      minimoCentavos: 2000,
      retiradaMinutos: 30,
      // Domingo fechado; sexta e sábado fecham depois da meia-noite.
      horarios: [
        dia(false),
        dia(true),
        dia(true),
        dia(true),
        dia(true),
        dia(true, "18:00", "02:00"),
        dia(true, "18:00", "02:00"),
      ],
      fechamentos: ["2026-12-25"],
      pausada: false,
      logo: "logo-ficticio",
      fusoHorario: "America/Sao_Paulo",
    },
    categorias: [
      {
        nome: "Pizzas",
        produtos: [
          {
            id: "prod-pizza",
            nome: "Pizza grande",
            descricao: "Escolha até dois sabores.",
            foto: "foto-pizza",
            baseCentavos: 0,
            emFalta: false,
            grupos: [
              {
                id: "grupo-sabores",
                nome: "Sabores",
                minimo: 1,
                maximo: 2,
                calculo: "MEDIA",
                opcoes: [
                  {
                    id: "opc-marguerita",
                    nome: "Marguerita",
                    precoCentavos: 5990,
                    descricao: "Molho, muçarela e manjericão.",
                    foto: null,
                    emFalta: false,
                  },
                  {
                    id: "opc-calabresa",
                    nome: "Calabresa",
                    precoCentavos: 6290,
                    descricao: "",
                    foto: null,
                    emFalta: true,
                  },
                ],
              },
              {
                id: "grupo-borda",
                nome: "Borda",
                minimo: 0,
                maximo: 1,
                calculo: "SOMA",
                opcoes: [
                  {
                    id: "opc-catupiry",
                    nome: "Borda de catupiry",
                    precoCentavos: 800,
                    descricao: "",
                    foto: null,
                    emFalta: false,
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        nome: "Bebidas",
        produtos: [
          {
            id: "prod-refri",
            nome: "Refrigerante lata",
            descricao: "",
            foto: null,
            baseCentavos: 700,
            emFalta: true,
            grupos: [],
          },
        ],
      },
    ],
    atualizadoEm: "2026-12-30T15:00:00.000Z",
  };
}

/** Pedido de entrega pago no aplicativo, no formato `Order` do padrão. */
export function pedidoDeExemplo(mudancas: Partial<PedidoOd> = {}): PedidoOd {
  return {
    id: "3f1d5f0a-6d1c-4f57-9a57-6a1b8f0c2d11",
    type: "DELIVERY",
    displayId: "A123",
    createdAt: "2026-12-31T21:00:00Z",
    orderTiming: "INSTANT",
    preparationStartDateTime: "2026-12-31T21:00:00Z",
    merchant: { id: MERCHANT_DE_EXEMPLO, name: "Pizzaria Fictícia" },
    items: [
      {
        id: "8a6f4c2e-0b1d-4e3f-a5b7-c9d1e3f5a7b9",
        name: "Pizza grande",
        externalCode: "prod-pizza",
        unit: "UN",
        quantity: 1,
        specialInstructions: "Sem cebola",
        unitPrice: { value: 0, currency: "BRL" },
        totalPrice: { value: 67.9, currency: "BRL" },
        options: [
          {
            id: "1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d",
            name: "Marguerita",
            externalCode: "opc-marguerita",
            unit: "UN",
            quantity: 1,
            unitPrice: { value: 59.9, currency: "BRL" },
            totalPrice: { value: 59.9, currency: "BRL" },
          },
          {
            id: "2c3d4e5f-6071-4b2c-9d3e-4f5a6b7c8d9e",
            name: "Borda de catupiry",
            externalCode: "opc-catupiry",
            unit: "UN",
            quantity: 1,
            unitPrice: { value: 8, currency: "BRL" },
            totalPrice: { value: 8, currency: "BRL" },
          },
        ],
      },
    ],
    otherFees: [
      {
        name: "Taxa de entrega",
        type: "DELIVERY_FEE",
        receivedBy: "MERCHANT",
        price: { value: 7.5, currency: "BRL" },
      },
      {
        name: "Taxa de serviço",
        type: "SERVICE_FEE",
        receivedBy: "MARKETPLACE",
        price: { value: 1.99, currency: "BRL" },
      },
    ],
    total: {
      itemsPrice: { value: 67.9, currency: "BRL" },
      otherFees: { value: 9.49, currency: "BRL" },
      discount: { value: 5, currency: "BRL" },
      orderAmount: { value: 72.39, currency: "BRL" },
    },
    payments: {
      prepaid: 72.39,
      pending: 0,
      methods: [
        { value: 72.39, currency: "BRL", type: "PREPAID", method: "CREDIT" },
      ],
    },
    customer: {
      id: "5e6f7a8b-9c0d-4e1f-a2b3-c4d5e6f7a8b9",
      name: "Fulana de Teste",
      documentNumber: "00000000191",
      phone: { number: "+55 (11) 98888-7777" },
      ordersCountOnMerchant: 3,
    },
    delivery: {
      deliveredBy: "MERCHANT",
      deliveryAddress: {
        country: "BR",
        state: "São Paulo",
        city: "São Paulo",
        district: "Bela Vista",
        street: "Avenida Inventada",
        number: "1500",
        complement: "Apto 42",
        reference: "Portão azul",
        formattedAddress: "Avenida Inventada, 1500 - Bela Vista",
        postalCode: "01310-100",
        coordinates: { latitude: -23.56, longitude: -46.65 },
      },
      estimatedDeliveryDateTime: "2026-12-31T21:50:00Z",
    },
    sendDelivered: true,
    extraInfo: "Interfone 42",
    ...mudancas,
  };
}
