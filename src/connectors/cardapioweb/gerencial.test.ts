import assert from "node:assert/strict";
import { test } from "node:test";
import { ClienteCw } from "./client";
import { configApiCw, ErroCw } from "./config";
import { detalheFicticioCw } from "./fixtures";
import { fracaoDaOpcaoCw, resumoGerencialCw } from "./gerencial";
import { normalizarPedidoRecebidoCw } from "./pedido-recebido";
import { detalhePedidoCw } from "./schemas";

const ler = (mudancas?: Record<string, unknown>) =>
  detalhePedidoCw.parse(detalheFicticioCw(mudancas));

test("pizza meio a meio continua um item: dois sabores em metades e a borda inteira", () => {
  const g = resumoGerencialCw(ler());
  assert.equal(g.itens.length, 1);
  assert.equal(g.itens[0].totalCentavos, 9200);
  const [calabresa, queijos, borda] = g.itens[0].opcoes;
  assert.equal(fracaoDaOpcaoCw(calabresa), 0.5);
  assert.equal(fracaoDaOpcaoCw(queijos), 0.5);
  assert.equal(fracaoDaOpcaoCw(borda), 1);
  // O valor cobrado é o que veio registrado, sem média nem maior preço.
  assert.equal(calabresa.unitarioCentavos, 4000);
  assert.equal(queijos.unitarioCentavos, 4400);
  assert.equal(
    fracaoDaOpcaoCw({ quantidade: 1, escolhidasNoGrupo: null }),
    null,
  );
});

test("resumo gerencial não leva nome, telefone nem endereço do cliente", () => {
  const texto = JSON.stringify(resumoGerencialCw(ler()));
  for (const proibido of [
    "Cliente Fictício",
    "11999990000",
    "Rua Exemplo",
    "01001000",
  ])
    assert.equal(texto.includes(proibido), false);
});

test("desconto, entrega gratuita, pagamento dividido e troco são preservados", () => {
  const g = resumoGerencialCw(
    ler({
      delivery_fee: 0,
      total: 82,
      discounts: [
        {
          kind: "discount",
          category: "coupon",
          sponsorship: "merchant",
          total: 10,
          coupon_code: "BEMVINDO",
        },
        { kind: "free_delivery", category: "other", total: 0 },
      ],
      payments: [
        {
          total: 50,
          payment_method: "money",
          payment_type: "offline",
          status: "pending",
          change_for: 100,
        },
        {
          total: 32,
          payment_method: "credit_card",
          payment_type: "offline",
          status: "pending",
          card_brand: "Visa",
        },
      ],
    }),
  );
  assert.equal(g.totais.freteCentavos, 0);
  assert.equal(g.totais.descontosCentavos, 1000);
  assert.equal(g.descontos[0].cupom, "BEMVINDO");
  assert.deepEqual(
    g.pagamentos.map((p) => [
      p.meio,
      p.centavos,
      p.trocoParaCentavos,
      p.bandeira,
    ]),
    [
      ["money", 5000, 10000, null],
      ["credit_card", 3200, null, "Visa"],
    ],
  );
});

test("origem comercial é separada do provedor: iFood pela Cardápio Web continua iFood", () => {
  const ifood = resumoGerencialCw(
    ler({
      sales_channel: "ifood",
      external_order_id: "abc-123",
      delivered_by: "ifood",
    }),
  );
  assert.equal(ifood.provedor, "CARDAPIO_WEB");
  assert.equal(ifood.origemComercial, "IFOOD");
  assert.equal(ifood.marketplace, true);
  assert.equal(resumoGerencialCw(ler()).origemComercial, "CARDAPIO_WEB");
  assert.equal(
    resumoGerencialCw(ler({ sales_channel: "integration" })).origemComercial,
    "INTEGRACAO",
  );
});

test("retirada, agendado, cancelado e item sem vínculo com o catálogo são lidos", () => {
  const retirada = ler({
    order_type: "takeout",
    delivery_address: null,
    delivery_fee: 0,
  });
  assert.equal(normalizarPedidoRecebidoCw(retirada).modalidade, "RETIRADA");
  const agendado = ler({
    status: "scheduled_confirmed",
    order_timing: "scheduled",
    schedule: { scheduled_date_time_start: "2026-12-31T20:00:00-03:00" },
  });
  assert.equal(resumoGerencialCw(agendado).agendado, true);
  assert.equal(normalizarPedidoRecebidoCw(agendado).etapa, "AGENDADO");
  const cancelado = ler({ status: "canceled", cancellation_reason: "Teste" });
  assert.equal(normalizarPedidoRecebidoCw(cancelado).etapa, "CANCELADO");
  const semVinculo = ler({
    sales_channel: "integration",
    items: [
      {
        item_id: null,
        name: "Item avulso",
        quantity: 1,
        unit_price: 92,
        total_price: 92,
        options: [],
      },
    ],
  });
  assert.equal(resumoGerencialCw(semVinculo).itensSemVinculo, 1);
  assert.equal(
    normalizarPedidoRecebidoCw(semVinculo).itens[0].produtoId,
    "externo:sem-vinculo",
  );
  assert.equal(
    resumoGerencialCw(ler({ status: "status_novo" })).statusConhecido,
    false,
  );
});

const config = configApiCw("sandbox");
const corpo = { order_id: "tetteo-1" } as never;
function cliente(
  resposta: () => Response | Promise<Response>,
  chamadas: Request[] = [],
) {
  return new ClienteCw(config, (async (input: URL, init: RequestInit) => {
    chamadas.push(new Request(input, init));
    return resposta();
  }) as unknown as typeof fetch);
}
async function codigo(acao: () => Promise<unknown>) {
  try {
    await acao();
    return "ok";
  } catch (erro) {
    return erro instanceof ErroCw ? erro : String(erro);
  }
}

test("criação de pedido envia JSON com Bearer e lê o identificador devolvido", async () => {
  const chamadas: Request[] = [];
  const criado = await cliente(
    () =>
      Response.json(
        {
          id: 1001,
          status: "waiting_confirmation",
          created_at: "2026-12-30T19:00:00-03:00",
          updated_at: "2026-12-30T19:00:00-03:00",
        },
        { status: 201 },
      ),
    chamadas,
  ).criarPedido("token-ficticio", corpo);
  assert.equal(criado.id, 1001);
  assert.equal(chamadas[0].method, "POST");
  assert.equal(
    chamadas[0].headers.get("authorization"),
    "Bearer token-ficticio",
  );
  assert.equal(chamadas[0].headers.get("content-type"), "application/json");
  assert.equal(new URL(chamadas[0].url).pathname, "/api/partner/v1/orders");
  assert.deepEqual(await chamadas[0].json(), { order_id: "tetteo-1" });
});

test("falhas do fornecedor viram códigos distintos, sem vazar o corpo da resposta", async () => {
  const e422 = await codigo(() =>
    cliente(() =>
      Response.json(
        { errors: ["Order already exists", "x".repeat(900)] },
        { status: 422 },
      ),
    ).criarPedido("t", corpo),
  );
  assert.ok(e422 instanceof ErroCw);
  assert.equal(e422.codigo, "validacao");
  assert.equal(e422.detalhes[0], "Order already exists");
  assert.equal(e422.detalhes[1].length, 300);
  const casos: [number, string][] = [
    [429, "limite"],
    [401, "reconectar"],
    [403, "escopo"],
    [404, "nao_encontrado"],
    [503, "indisponivel"],
  ];
  for (const [status, esperado] of casos) {
    const erro = await codigo(() =>
      cliente(() => new Response("{}", { status })).criarPedido("t", corpo),
    );
    assert.ok(erro instanceof ErroCw);
    assert.equal(erro.codigo, esperado);
  }
  const rede = await codigo(() =>
    cliente(() => Promise.reject(new TypeError("timeout"))).criarPedido(
      "t",
      corpo,
    ),
  );
  assert.ok(rede instanceof ErroCw);
  assert.equal(rede.codigo, "rede");
});

test("ação de status aceita 204 e traduz a recusa de transição", async () => {
  const chamadas: Request[] = [];
  await cliente(() => new Response(null, { status: 204 }), chamadas).acao(
    "t",
    9001,
    "cancel",
    "Teste",
  );
  assert.equal(
    new URL(chamadas[0].url).pathname,
    "/api/partner/v1/orders/9001/cancel",
  );
  assert.deepEqual(await chamadas[0].json(), { cancellation_reason: "Teste" });
  const recusa = await codigo(() =>
    cliente(() =>
      Response.json(
        {
          code: 4003,
          message: "Essa transição de status não é permitida para esse pedido.",
        },
        { status: 400 },
      ),
    ).acao("t", 9001, "dispatch"),
  );
  assert.ok(recusa instanceof ErroCw);
  assert.equal(recusa.codigo, "transicao");
  assert.match(recusa.detalhes[0], /transição/);
});
