import test from "node:test";
import assert from "node:assert/strict";
import { SaiposClient, SaiposError, type SaiposCompleteSale } from "./client";
import { itemSaipos, produtosVendidos } from "./detalhes";
import { normalizarVenda } from "./normalizar";
import {
  diasDeRevisao,
  dividirPeriodos,
  normalizarComplemento,
  recuarCobertura,
} from "./relatorios";

// Respostas SIMULADAS a partir da documentação; não são dados reais da Saipos.
const venda = (extra: Partial<SaiposCompleteSale> = {}) =>
  ({
    id_store: 1,
    id_sale: 10,
    total_amount: 100,
    canceled: "N",
    shift_date: "2026-12-20",
    created_at: "2026-12-20T23:50:00",
    updated_at: "2026-12-21T01:00:00",
    ...extra,
  }) as SaiposCompleteSale;

test("vários pagamentos somam uma venda; diferença e transações são separadas", () => {
  const r = normalizarComplemento(
    venda({
      payments: [
        { payment_amount: 60, desc_store_payment_type: "Pix" },
        {
          payment_amount: "40.00",
          desc_store_payment_type: "Dinheiro",
          change_for: 50,
        },
      ],
      payment_transaction_smartpos: [
        { payment_amount: 60, approved: true, cancelled: false },
      ],
      payment_transaction_tef: [{ payment_amount: 5, approved: "N" }],
    }),
  );
  assert.equal(r.complemento.qtdPagamentos, 2);
  assert.equal(r.complemento.diferencaPagamentos, 0);
  assert.deepEqual(
    r.pagamentos.map((p) => [p.forma, p.valorCentavos, p.trocoParaCentavos]),
    [
      ["Pix", 6000, null],
      ["Dinheiro", 4000, 5000],
    ],
  );
  assert.deepEqual(
    r.transacoes.map((t) => [t.tipo, t.aprovada, t.cancelada]),
    [
      ["SMARTPOS", true, false],
      ["TEF", false, null],
    ],
  );
});

test("ausente não vira zero, zero continua zero e bloco inválido não derruba a venda", () => {
  const vazio = normalizarComplemento(venda()).complemento;
  assert.equal(vazio.descontoCentavos, null);
  assert.equal(vazio.qtdPagamentos, null);
  assert.equal(vazio.diferencaPagamentos, null);
  assert.deepEqual(vazio.blocosRecusados, []);
  const zero = normalizarComplemento(
    venda({ totals: { total_discount: 0 }, delivery: null, payments: [] }),
  ).complemento;
  assert.equal(zero.descontoCentavos, 0);
  assert.equal(zero.qtdPagamentos, 0);
  // total_amount real vem fora de `totals`; os demais podem seguir o mesmo caminho.
  assert.equal(
    normalizarComplemento(venda({ total_discount: 7.5 })).complemento
      .descontoCentavos,
    750,
  );
  const ruim = normalizarComplemento(
    venda({
      delivery: "texto",
      payments: [{ payment_amount: "R$ 10" }],
      table_order: { customers_on_table: 4, id_store_table: 9 },
    }),
  );
  assert.deepEqual(ruim.complemento.blocosRecusados, ["delivery", "payments"]);
  assert.equal(ruim.complemento.diferencaPagamentos, null);
  assert.equal(ruim.complemento.clientesMesa, 4);
  assert.equal(ruim.complemento.mesaId, "9");
});

test("endereço completo, telefone, NSU e autorização nunca saem do normalizador", () => {
  const texto = JSON.stringify(
    normalizarComplemento(
      venda({
        delivery: {
          district: "Centro",
          street: "SEGREDO-RUA",
          number: "SEGREDO-NUM",
          complement: "SEGREDO-APTO",
        },
        payment_transaction_tef: [{ payment_amount: 1, nsu: "SEGREDO-NSU" }],
        payment_transaction_smartpos: [
          { payment_amount: 1, authorization_code: "SEGREDO-AUT" },
        ],
      }),
    ),
  );
  assert.match(texto, /Centro/);
  assert.doesNotMatch(texto, /SEGREDO/);
});

test("variação do item chega ao banco e separa os tamanhos", () => {
  const item = (nome: string, variacao: unknown) =>
    itemSaipos.parse({
      id_sale_item: 1,
      id_store_item: 1,
      id_store_variation: variacao,
      desc_sale_item: nome,
      quantity: 1,
      unit_price: 50,
      deleted: "N",
    });
  const itens = [item("Pizza Pequena", 10), item("Pizza Grande", "11")];
  assert.deepEqual(
    itens.map((i) => i.id_store_variation),
    ["10", "11"],
  );
  assert.equal(
    produtosVendidos([{ cancelada: false, itensSaipos: itens }]).length,
    2,
  );
  assert.equal(item("Outro", { x: 1 }).id_store_variation, undefined);
});

test("antes e depois da meia-noite: o turno da Saipos manda, a criação é preservada", () => {
  const antes = normalizarVenda(venda(), 1),
    depois = normalizarVenda(venda({ created_at: "2026-12-21T00:30:00" }), 1);
  assert.equal(antes.dataTurno, "2026-12-20");
  assert.equal(depois.dataTurno, "2026-12-20");
  assert.equal(
    depois.criadaNoSaiposEm.toISOString(),
    "2026-12-21T03:30:00.000Z",
  );
});

test("histórico é dividido em até 15 dias sem lacuna nem sobreposição", () => {
  assert.deepEqual(dividirPeriodos("2026-01-01", "2026-02-05"), [
    { de: "2026-01-01", ate: "2026-01-15" },
    { de: "2026-01-16", ate: "2026-01-30" },
    { de: "2026-01-31", ate: "2026-02-05" },
  ]);
  assert.equal(dividirPeriodos("2026-01-01", "2026-01-01").length, 1);
});

test("cobertura para no primeiro buraco e continua depois que ele é resolvido", () => {
  const a = { de: "2026-01-16", ate: "2026-01-30" },
    b = { de: "2026-01-01", ate: "2026-01-15" };
  assert.equal(recuarCobertura("2026-01-31", [b]), "2026-01-31");
  assert.equal(recuarCobertura("2026-01-31", [b, a]), "2026-01-01");
  assert.equal(recuarCobertura("2026-01-20", [a]), "2026-01-16");
});

test("janela de revisão recusa valores fora de 3 a 14 dias", () => {
  assert.equal(diasDeRevisao(""), 3);
  assert.equal(diasDeRevisao("7"), 7);
  for (const v of ["0", "2", "15", "x"])
    assert.throws(() => diasDeRevisao(v), SaiposError);
});

test("cliente pagina até o fim, separa lojas e o teste de acesso não expõe token", async () => {
  const anterior = process.env.SAIPOS_TOKEN;
  process.env.SAIPOS_TOKEN = "token-secreto-de-teste";
  try {
    const offsets: string[] = [];
    const cliente = new SaiposClient((async (url: URL) => {
      const offset = url.searchParams.get("p_offset")!;
      offsets.push(offset);
      return Response.json(
        offset === "0"
          ? Array.from({ length: 300 }, (_, i) => venda({ id_sale: i + 1 }))
          : [venda({ id_sale: 301 }), venda({ id_sale: 302, id_store: 2 })],
      );
    }) as unknown as typeof fetch);
    const vendas = await cliente.completeSales(
      {
        start: "2026-12-20T00:00:00",
        end: "2026-12-20T23:59:59",
        column: "shift_date",
      },
      1,
    );
    assert.deepEqual(offsets, ["0", "300"]);
    assert.equal(vendas.length, 301);
    const negado = new SaiposClient((async () =>
      Response.json(
        { code: "P0001", message: "Cliente não autorizado" },
        { status: 401 },
      )) as unknown as typeof fetch);
    await assert.rejects(
      () => negado.checkAccess("2026-12-20", 1),
      (e: unknown) =>
        e instanceof SaiposError &&
        e.kind === "unauthorized" &&
        !e.message.includes("token-secreto"),
    );
    delete process.env.SAIPOS_TOKEN;
    assert.throws(
      () => new SaiposClient(),
      (e: unknown) => e instanceof SaiposError && e.kind === "configuration",
    );
  } finally {
    if (anterior === undefined) delete process.env.SAIPOS_TOKEN;
    else process.env.SAIPOS_TOKEN = anterior;
  }
});
