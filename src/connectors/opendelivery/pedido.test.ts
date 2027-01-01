import assert from "node:assert/strict";
import { test } from "node:test";
import { andamentoOd } from "./andamento";
import { pedidoDeExemplo } from "./amostras";
import {
  centavosOd,
  normalizarPedidoOd,
  resumirPedidoOd,
  ufOd,
} from "./pedido";
import { esquemaEventoOd, esquemaPedidoOd } from "./schemas";

const opcoes = {
  origem: "Aplicativo Fictício",
  chave: "0d9f6c1e-5b7a-5c3d-9e1f-2a4b6c8d0e1f",
  agora: new Date("2026-12-31T21:05:00Z"),
};
const normalizar = (mudancas: Parameters<typeof pedidoDeExemplo>[0] = {}) =>
  normalizarPedidoOd(esquemaPedidoOd.parse(pedidoDeExemplo(mudancas)), opcoes);
const motivo = (resultado: ReturnType<typeof normalizar>) => {
  assert.equal(resultado.ok, false, "deveria ter sido recusado");
  return resultado.ok ? "" : resultado.motivo;
};

test("entrega paga no aplicativo vira o pedido neutro do PDV", () => {
  const resultado = normalizar();
  assert.ok(resultado.ok);
  assert.deepEqual(resultado.pedido, {
    chave: opcoes.chave,
    origem: "Aplicativo Fictício",
    numeroOrigem: "A123",
    modalidade: "ENTREGA",
    cliente: { nome: "Fulana de Teste", telefone: "5511988887777" },
    entrega: {
      endereco: {
        logradouro: "Avenida Inventada",
        numero: "1500",
        complemento: "Apto 42",
        bairro: "Bela Vista",
        cidade: "São Paulo",
        uf: "SP",
        cep: "01310100",
        referencia: "Portão azul",
      },
      freteCentavos: 750,
      prazoMinutos: 45,
    },
    itens: [
      {
        produtoId: "prod-pizza",
        quantidade: 1,
        opcoes: ["opc-marguerita", "opc-catupiry"],
        observacao: "Sem cebola",
      },
    ],
    itensCentavos: 6790,
    outrasTaxasCentavos: 199,
    descontoCentavos: 500,
    totalCentavos: 7239,
    pagamento: {
      pagoCentavos: 7239,
      pendenteCentavos: 0,
      forma: "CREDITO",
      descricao: "Crédito R$ 72,39 (pago no aplicativo)",
      trocoParaCentavos: null,
    },
    observacao: "Aplicativo Fictício #A123 · Interfone 42",
  });
  const p = resultado.pedido;
  assert.equal(
    p.itensCentavos +
      (p.entrega?.freteCentavos ?? 0) +
      p.outrasTaxasCentavos -
      p.descontoCentavos,
    p.totalCentavos,
  );
});

test("retirada em dinheiro com troco; frete de retirada vira outra taxa", () => {
  const exemplo = pedidoDeExemplo();
  const resultado = normalizar({
    type: "TAKEOUT",
    delivery: undefined,
    takeout: { mode: "DEFAULT", takeoutDateTime: "2026-12-31T21:40:00Z" },
    customer: null,
    payments: {
      prepaid: 0,
      pending: 72.39,
      methods: [
        {
          value: 72.39,
          currency: "BRL",
          type: "PENDING",
          method: "CASH",
          changeFor: 100,
        },
      ],
    },
    items: [{ ...exemplo.items[0], quantity: 2, options: null }],
  });
  assert.ok(resultado.ok);
  const p = resultado.pedido;
  assert.equal(p.modalidade, "RETIRADA");
  assert.equal(p.entrega, undefined);
  assert.equal(p.outrasTaxasCentavos, 949);
  assert.deepEqual(p.pagamento, {
    pagoCentavos: 0,
    pendenteCentavos: 7239,
    forma: "DINHEIRO",
    descricao: "Dinheiro R$ 72,39 (a receber)",
    trocoParaCentavos: 10000,
  });
  assert.deepEqual(p.cliente, {
    nome: "Cliente Aplicativo Fictício",
    telefone: "",
  });
  assert.deepEqual(p.itens[0], {
    produtoId: "prod-pizza",
    quantidade: 2,
    opcoes: [],
    observacao: "Sem cebola",
  });
});

test("formas de pagamento, agendamento e entrega do aplicativo na observação", () => {
  const forma = (method: string) => {
    const r = normalizar({
      payments: {
        prepaid: 72.39,
        pending: 0,
        methods: [{ value: 72.39, currency: "BRL", type: "PREPAID", method }],
      },
    });
    assert.ok(r.ok);
    return r.pedido.pagamento.forma;
  };
  assert.deepEqual(
    ["CREDIT", "CREDIT_DEBIT", "DEBIT", "PIX", "MEAL_VOUCHER", "INVENTADO"].map(
      forma,
    ),
    ["CREDITO", "CREDITO", "DEBITO", "PIX", "PIX", "PIX"],
  );
  const misto = normalizar({
    payments: {
      prepaid: 50,
      pending: 22.39,
      methods: [
        { value: 50, currency: "BRL", type: "PREPAID", method: "MEAL_VOUCHER" },
        { value: 22.39, currency: "BRL", type: "PENDING", method: "DEBIT" },
      ],
    },
  });
  assert.ok(misto.ok);
  assert.equal(misto.pedido.pagamento.forma, "PIX");
  assert.equal(
    misto.pedido.pagamento.descricao,
    "Vale-refeição R$ 50,00 (pago no aplicativo); Débito R$ 22,39 (a receber)",
  );
  const exemplo = pedidoDeExemplo();
  const agendado = normalizar({
    orderTiming: "SCHEDULED",
    schedule: {
      scheduledDateTimeStart: "2027-01-01T22:30:00Z",
      scheduledDateTimeEnd: "2027-01-01T23:00:00Z",
    },
    delivery: { ...exemplo.delivery!, deliveredBy: "MARKETPLACE" },
    extraInfo: "x".repeat(900),
  });
  assert.ok(agendado.ok);
  assert.match(agendado.pedido.observacao, /Agendado para 01\/01,? 19:30/);
  assert.match(agendado.pedido.observacao, /Entrega por conta do aplicativo/);
  assert.equal(agendado.pedido.observacao.length, 500);
  assert.equal(agendado.pedido.entrega?.prazoMinutos, 45);
  assert.match(agendado.resumo.agendadoPara ?? "", /19:30/);
  // Previsão ausente ou já vencida não quebra o prazo.
  const semPrevisao = normalizar({
    delivery: { ...exemplo.delivery!, estimatedDeliveryDateTime: null },
  });
  assert.ok(semPrevisao.ok && semPrevisao.pedido.entrega?.prazoMinutos === 60);
  const vencida = normalizar({
    delivery: {
      ...exemplo.delivery!,
      estimatedDeliveryDateTime: "2026-12-31T20:00:00Z",
    },
  });
  assert.ok(vencida.ok && vencida.pedido.entrega?.prazoMinutos === 1);
});

test("o que o PDV não registra vai para a equipe com o motivo", () => {
  const exemplo = pedidoDeExemplo();
  const item = exemplo.items[0];
  const opcao = item.options![0];
  assert.equal(
    motivo(
      normalizar({
        items: [{ ...item, options: [{ ...opcao, quantity: 2 }] }],
      }),
    ),
    "O pedido traz um adicional repetido, que o PDV não registra.",
  );
  assert.match(
    motivo(normalizar({ items: [{ ...item, quantity: 1.5 }] })),
    /fracionada/,
  );
  assert.match(
    motivo(normalizar({ items: [{ ...item, quantity: 0 }] })),
    /fracionada/,
  );
  assert.match(
    motivo(normalizar({ items: [{ ...item, unit: "KG" }] })),
    /peso/,
  );
  assert.match(
    motivo(normalizar({ items: [{ ...item, externalCode: " " }] })),
    /sem o código/,
  );
  assert.match(
    motivo(
      normalizar({
        items: [{ ...item, options: [{ ...opcao, externalCode: null }] }],
      }),
    ),
    /adicional sem o código/,
  );
  assert.match(motivo(normalizar({ type: "INDOOR" })), /consumo no local/);
  assert.match(
    motivo(
      normalizar({
        delivery: {
          ...exemplo.delivery!,
          deliveryAddress: {
            ...exemplo.delivery!.deliveryAddress,
            state: "Atlântida",
          },
        },
      }),
    ),
    /estado/,
  );
  assert.match(motivo(normalizar({ delivery: null })), /sem endereço/);
  assert.match(
    motivo(
      normalizar({
        total: {
          ...exemplo.total,
          orderAmount: { value: 72.395, currency: "BRL" },
        },
      }),
    ),
    /fração de centavo/,
  );
  assert.match(
    motivo(
      normalizar({
        total: {
          ...exemplo.total,
          orderAmount: { value: 72.39, currency: "USD" },
        },
      }),
    ),
    /reais/,
  );
  assert.match(
    motivo(
      normalizar({
        total: { ...exemplo.total, otherFees: { value: 1, currency: "BRL" } },
      }),
    ),
    /taxas/,
  );
});

test("resumo e motivos não levam dado do cliente", () => {
  const resultado = normalizar();
  assert.ok(resultado.ok);
  const resumo = JSON.stringify(resultado.resumo);
  for (const segredo of [
    "Fulana",
    "98888",
    "00000000191",
    "Avenida Inventada",
    "1500",
    "01310",
    "Bela Vista",
    "Apto 42",
    "Portão azul",
    "Interfone",
    "Sem cebola",
  ])
    assert.ok(!resumo.includes(segredo), `resumo contém ${segredo}`);
  assert.deepEqual(resultado.resumo, {
    displayId: "A123",
    modalidade: "ENTREGA",
    itens: [
      {
        nome: "Pizza grande",
        quantidade: 1,
        opcoes: ["Marguerita", "Borda de catupiry"],
      },
    ],
    itensCentavos: 6790,
    taxasCentavos: 949,
    descontoCentavos: 500,
    totalCentavos: 7239,
    pagamento: {
      pagoCentavos: 7239,
      pendenteCentavos: 0,
      descricao: "Crédito R$ 72,39 (pago no aplicativo)",
    },
    agendadoPara: null,
    enviarEntregue: true,
  });
  // O resumo existe também para o pedido que não pôde ser aceito.
  const mesa = resumirPedidoOd(
    esquemaPedidoOd.parse(pedidoDeExemplo({ type: "INDOOR" })),
  );
  assert.equal(mesa.modalidade, "MESA");
});

test("centavos exatos e estados", () => {
  assert.equal(centavosOd(59.9), 5990);
  assert.equal(centavosOd(0.07), 7);
  assert.equal(centavosOd(1.15), 115);
  assert.equal(centavosOd(19.99), 1999);
  assert.equal(centavosOd(10), 1000);
  assert.equal(centavosOd(0.005), null);
  assert.equal(centavosOd(1.234), null);
  assert.deepEqual(
    [
      "sp",
      "BR-RJ",
      "Minas Gerais",
      " ceará ",
      "Rio Grande do Sul",
      "XX",
      "",
    ].map(ufOd),
    ["SP", "RJ", "MG", "CE", "RS", null, null],
  );
});

test("esquemas toleram campo a mais e nulo em opcional, e recusam o essencial", () => {
  const evento = {
    eventId: "a3c6b0d2-1e4f-4a7b-9c8d-0e1f2a3b4c5d",
    eventType: "CREATED",
    orderId: "3f1d5f0a-6d1c-4f57-9a57-6a1b8f0c2d11",
    orderURL: "https://qualquer.example/v1/orders/x",
    createdAt: "2026-12-31T21:00:00.000Z",
    campoNovo: { qualquer: true },
    sourceAppId: null,
  };
  assert.ok(esquemaEventoOd.safeParse(evento).success);
  assert.ok(
    esquemaEventoOd.safeParse({ ...evento, eventType: "TIPO_DO_FUTURO" })
      .success,
  );
  for (const ruim of [
    { ...evento, orderId: "../../admin" },
    { ...evento, orderId: "a/b" },
    { ...evento, eventId: "" },
    { ...evento, createdAt: "ontem" },
    { ...evento, eventType: "created; drop" },
  ])
    assert.equal(esquemaEventoOd.safeParse(ruim).success, false);
  const pedido = pedidoDeExemplo();
  assert.ok(
    esquemaPedidoOd.safeParse({ ...pedido, novidade: 1, extraInfo: null })
      .success,
  );
  assert.equal(
    esquemaPedidoOd.safeParse({ ...pedido, items: [] }).success,
    false,
  );
  assert.equal(
    esquemaPedidoOd.safeParse({ ...pedido, total: undefined }).success,
    false,
  );
});

test("andamento do PDV vira avisos na ordem certa", () => {
  const entrega = {
    statusEnviado: "COZINHA",
    modalidade: "ENTREGA",
    enviarEntregue: true,
    cancelamentoPedido: false,
  };
  const tipos = (
    pedido: typeof entrega,
    status: Parameters<typeof andamentoOd>[1]["status"],
  ) => {
    const passo = andamentoOd(pedido, { status, motivoCancelamento: null });
    return passo && [passo.acoes.map((a) => a.tipo), passo.estado ?? null];
  };
  assert.equal(tipos(entrega, "COZINHA"), null);
  assert.equal(tipos(entrega, "AGENDADO"), null);
  assert.deepEqual(tipos(entrega, "AGUARDANDO_COLETA"), [
    ["READY_FOR_PICKUP"],
    null,
  ]);
  assert.deepEqual(tipos(entrega, "SAIU_ENTREGA"), [["DISPATCH"], null]);
  assert.deepEqual(
    tipos({ ...entrega, statusEnviado: "SAIU_ENTREGA" }, "ENTREGUE"),
    [["DELIVERED"], "CONCLUIDO"],
  );
  // Pulou etapas: o aplicativo ouve a saída antes da entrega.
  assert.deepEqual(tipos(entrega, "ENTREGUE"), [
    ["DISPATCH", "DELIVERED"],
    "CONCLUIDO",
  ]);
  assert.deepEqual(tipos({ ...entrega, enviarEntregue: false }, "ENTREGUE"), [
    ["DISPATCH"],
    "CONCLUIDO",
  ]);
  // Voltar no PDV não gera aviso.
  assert.equal(
    tipos({ ...entrega, statusEnviado: "SAIU_ENTREGA" }, "COZINHA"),
    null,
  );
  // Retirada nunca manda "saiu para entrega".
  const retirada = { ...entrega, modalidade: "RETIRADA" };
  assert.deepEqual(tipos(retirada, "SAIU_ENTREGA"), [
    ["READY_FOR_PICKUP"],
    null,
  ]);
  assert.deepEqual(tipos(retirada, "ENTREGUE"), [
    ["READY_FOR_PICKUP", "DELIVERED"],
    "CONCLUIDO",
  ]);
  const cancelado = andamentoOd(entrega, {
    status: "CANCELADO",
    motivoCancelamento: "  Faltou   massa ",
  });
  assert.deepEqual(cancelado, {
    acoes: [
      {
        tipo: "REQUEST_CANCELLATION",
        corpo: {
          reason: "Faltou massa",
          code: "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
          mode: "MANUAL",
        },
      },
    ],
    statusEnviado: "CANCELADO",
    estado: "CONCLUIDO",
  });
  // Cancelada a pedido do aplicativo: é aceite, não novo pedido de cancelamento.
  assert.deepEqual(
    tipos({ ...entrega, cancelamentoPedido: true }, "CANCELADO"),
    [["ACCEPT_CANCELLATION"], "CANCELADO_APP"],
  );
});
