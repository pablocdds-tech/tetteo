import assert from "node:assert/strict";
import { test } from "node:test";
import {
  montarPedidoCw,
  telefoneCw,
  type PedidoParaEnviarCw,
} from "./pedido-saida";

const agora = new Date("2026-12-30T22:10:00Z");
function pedido(
  mudancas: Partial<PedidoParaEnviarCw> = {},
): PedidoParaEnviarCw {
  return {
    referencia: "tetteo-pedido-1",
    numero: "42",
    modalidade: "ENTREGA",
    criadoEm: "2026-12-30T22:00:00.000Z",
    observacao: "",
    cliente: { nome: "Cliente Fictício", telefone: "(11) 99999-0000" },
    entrega: {
      uf: "sp",
      cidade: "São Paulo",
      bairro: "Centro",
      logradouro: "Rua Exemplo",
      numero: "10",
      cep: "01001-000",
      latitude: -23.55,
      longitude: -46.63,
    },
    freteCentavos: 1000,
    taxaCentavos: 200,
    descontoCentavos: 500,
    totalCentavos: 10600,
    itens: [
      {
        nome: "Pizza Margherita",
        quantidade: 2,
        precoUnitarioCentavos: 3500,
        totalCentavos: 9000,
        itemId: "3003",
        opcoes: [
          {
            nome: "Extra queijo",
            quantidade: 2,
            precoUnitarioCentavos: 500,
            opcaoId: "11",
          },
        ],
      },
      {
        nome: "Refrigerante",
        quantidade: 2,
        precoUnitarioCentavos: 450,
        totalCentavos: 900,
        opcoes: [],
      },
    ],
    pagamentos: [
      {
        metodoId: 102,
        valorCentavos: 5600,
        dinheiro: true,
        trocoParaCentavos: 10000,
      },
      { metodoId: 103, valorCentavos: 5000, dinheiro: false },
    ],
    ...mudancas,
  };
}

test("monta o corpo do exemplo oficial: totais, itens, opções, pagamento dividido e troco", () => {
  const r = montarPedidoCw(pedido(), agora);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.corpo.order_id, "tetteo-pedido-1");
  assert.equal(r.corpo.order_type, "delivery");
  assert.deepEqual(r.corpo.totals, {
    order_amount: 106,
    delivery_fee: 10,
    additional_fee: 2,
    discounts: 5,
  });
  assert.deepEqual(r.corpo.customer, {
    phone: "11999990000",
    name: "Cliente Fictício",
  });
  assert.equal(r.corpo.delivery_address?.state, "SP");
  assert.equal(r.corpo.delivery_address?.postal_code, "01001000");
  assert.equal(r.corpo.items[0].unit_price, 35);
  assert.equal(r.corpo.items[0].total_price, 90);
  assert.equal(r.corpo.items[0].options?.[0].unit_price, 5);
  assert.equal(r.corpo.items[1].unit_price, 4.5);
  assert.deepEqual(r.corpo.payments, [
    { total: 56, payment_method_id: 102, change_for: 100 },
    { total: 50, payment_method_id: 103 },
  ]);
  // Nenhum campo de agendamento, status ou canal é enviado.
  assert.equal("order_timing" in r.corpo, false);
  assert.equal("status" in r.corpo, false);
});

test("pizza meio a meio segue como um item com dois sabores e o valor cobrado inteiro", () => {
  const r = montarPedidoCw(
    pedido({
      freteCentavos: 0,
      taxaCentavos: 0,
      descontoCentavos: 0,
      totalCentavos: 9200,
      modalidade: "RETIRADA",
      cliente: null,
      entrega: null,
      itens: [
        {
          nome: "Pizza grande",
          quantidade: 1,
          precoUnitarioCentavos: 9200,
          totalCentavos: 9200,
          opcoes: [
            { nome: "Calabresa", quantidade: 1, precoUnitarioCentavos: 0 },
            { nome: "Quatro queijos", quantidade: 1, precoUnitarioCentavos: 0 },
            {
              nome: "Borda de catupiry",
              quantidade: 1,
              precoUnitarioCentavos: 0,
            },
          ],
        },
      ],
      pagamentos: [{ metodoId: 103, valorCentavos: 9200, dinheiro: false }],
    }),
    agora,
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.corpo.items.length, 1);
  assert.equal(r.corpo.items[0].options?.length, 3);
  assert.equal(r.corpo.items[0].total_price, 92);
  assert.equal("customer" in r.corpo, false);
  assert.equal("delivery_address" in r.corpo, false);
  assert.equal(r.corpo.totals.delivery_fee, 0);
});

test("entrega gratuita e produto gratuito são aceitos", () => {
  const r = montarPedidoCw(
    pedido({
      freteCentavos: 0,
      taxaCentavos: 0,
      descontoCentavos: 0,
      totalCentavos: 3000,
      itens: [
        {
          nome: "Pizza",
          quantidade: 1,
          precoUnitarioCentavos: 3000,
          totalCentavos: 3000,
          opcoes: [],
        },
        {
          nome: "Brinde",
          quantidade: 1,
          precoUnitarioCentavos: 0,
          totalCentavos: 0,
          opcoes: [],
        },
      ],
      pagamentos: [{ metodoId: 103, valorCentavos: 3000, dinheiro: false }],
    }),
    agora,
  );
  assert.equal(r.ok, true);
});

function erros(mudancas: Partial<PedidoParaEnviarCw>) {
  const r = montarPedidoCw(pedido(mudancas), agora);
  assert.equal(r.ok, false);
  return r.ok ? [] : r.erros.join(" | ");
}

test("pedido que não fecha a conta não sai", () => {
  assert.match(
    String(erros({ totalCentavos: 8700 })),
    /total do pedido não fecha/,
  );
  assert.match(
    String(
      erros({
        pagamentos: [{ metodoId: 102, valorCentavos: 5600, dinheiro: true }],
      }),
    ),
    /soma dos pagamentos/,
  );
  const item = pedido().itens[0];
  assert.match(
    String(
      erros({ itens: [{ ...item, totalCentavos: 8000 }, pedido().itens[1]] }),
    ),
    /não fecha com preço, opções e quantidade/,
  );
});

test("regras de cliente, endereço, troco e limites do contrato", () => {
  assert.match(String(erros({ cliente: { telefone: "1234" } })), /11 dígitos/);
  assert.match(String(erros({ cliente: null })), /telefone do cliente/);
  assert.match(String(erros({ entrega: null })), /precisa do endereço/);
  assert.match(
    String(
      erros({
        entrega: { ...pedido().entrega!, latitude: null, longitude: null },
      }),
    ),
    /coordenadas/,
  );
  assert.match(
    String(
      erros({
        pagamentos: [
          {
            metodoId: 102,
            valorCentavos: 5600,
            dinheiro: true,
            trocoParaCentavos: 5600,
          },
          { metodoId: 103, valorCentavos: 5000, dinheiro: false },
        ],
      }),
    ),
    /troco precisa ser maior/,
  );
  assert.match(
    String(
      erros({
        pagamentos: [
          {
            metodoId: 102,
            valorCentavos: 5600,
            dinheiro: false,
            trocoParaCentavos: 9000,
          },
          { metodoId: 103, valorCentavos: 5000, dinheiro: false },
        ],
      }),
    ),
    /troco só existe para dinheiro/,
  );
  assert.match(String(erros({ criadoEm: "2026-12-31T10:00:00Z" })), /futuro/);
  assert.match(
    String(erros({ modalidade: "RETIRADA" })),
    /Só pedido de entrega pode ter taxa/,
  );
  assert.match(
    String(
      erros({
        pagamentos: [{ metodoId: 0, valorCentavos: 10600, dinheiro: false }],
      }),
    ),
    /sem vínculo/,
  );
});

test("telefone aceita máscara e o código do país, e recusa o que não tem 11 dígitos", () => {
  assert.equal(telefoneCw("+55 (11) 99999-0000"), "11999990000");
  assert.equal(telefoneCw("11 3333-0000"), null);
});
