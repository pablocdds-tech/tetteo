import test from "node:test";
import assert from "node:assert/strict";
import {
  agregarProdutos,
  agregarStatus,
  filtrar,
  periodoRelatorio,
  resumirRelatorio,
  SEM_CANAL,
  type LinhaRelatorio,
} from "./relatorios";

type C = NonNullable<LinhaRelatorio["complemento"]>;
const linha = (
  extra: Partial<Omit<LinhaRelatorio, "complemento">>,
  c?: Partial<C>,
): LinhaRelatorio => ({
  totalCentavos: 10000,
  cancelada: false,
  modalidade: 1,
  origem: null,
  ...extra,
  complemento: c
    ? {
        turnoNome: null,
        descontoCentavos: null,
        acrescimoCentavos: null,
        entregaCentavos: null,
        servicoCentavos: null,
        entregaPor: null,
        bairro: null,
        entregadorId: null,
        entregadorNome: null,
        mesaId: null,
        comandaId: null,
        clientesMesa: null,
        qtdPagamentos: null,
        diferencaPagamentos: null,
        blocosRecusados: [],
        pagamentos: [],
        transacoes: [],
        ...c,
      }
    : null,
});

test("venda com dois pagamentos conta uma vez; taxas não somam ao total", () => {
  const r = resumirRelatorio([
    linha(
      {},
      {
        entregaCentavos: 800,
        bairro: "Centro",
        qtdPagamentos: 2,
        diferencaPagamentos: 0,
        pagamentos: [
          { forma: "Pix", valorCentavos: 6000 },
          { forma: "Dinheiro", valorCentavos: 4000 },
        ],
      },
    ),
    linha({}, { entregaCentavos: 0, bairro: "CENTRO" }),
    linha({}),
    linha({ cancelada: true, totalCentavos: 5000 }, { entregaCentavos: 900 }),
  ]);
  assert.equal(r.quantidade, 3);
  assert.equal(r.centavos, 30000);
  assert.deepEqual(r.canceladas, { quantidade: 1, centavos: 5000 });
  assert.deepEqual(r.taxaEntrega, { centavos: 800, informadas: 2 });
  assert.equal(r.pagamentos.variasFormas, 1);
  assert.equal(r.pagamentos.formas.length, 2);
  assert.equal(r.comComplemento, 2);
  assert.deepEqual(
    r.entregas.bairros.map((b) => [b.nome, b.quantidade]),
    [
      ["Centro", 2],
      ["Bairro não informado", 1],
    ],
  );
});

test("divergência de pagamento e transação cancelada aparecem sem alterar a venda", () => {
  const r = resumirRelatorio([
    linha({}, { qtdPagamentos: 1, diferencaPagamentos: -500 }),
    linha(
      { cancelada: true },
      {
        transacoes: [
          {
            tipo: "TEF",
            valorCentavos: 100,
            aprovada: true,
            cancelada: true,
          },
        ],
      },
    ),
  ]);
  assert.equal(r.pagamentos.divergentes, 1);
  assert.equal(r.pagamentos.diferencaCentavos, -500);
  assert.equal(r.pagamentos.transacoes[0].situacao, "Cancelada");
  assert.equal(r.centavos, 10000);
});

test("filtros separam turno, canal ausente e atendimento", () => {
  const linhas = [
    linha({ origem: "iFood" }, { turnoNome: "Noite" }),
    linha({ modalidade: 3 }, { turnoNome: "Almoço" }),
  ];
  assert.equal(filtrar(linhas, { canal: SEM_CANAL }).length, 1);
  assert.equal(filtrar(linhas, { canal: "iFood", turno: "Noite" }).length, 1);
  assert.equal(filtrar(linhas, { modalidade: "3" }).length, 1);
  assert.equal(filtrar(linhas, {}).length, 2);
});

test("produtos ignoram excluídos, transferidos e canceladas; sabores contam por item", () => {
  const item = (extra: object) => ({
    id_store_item: 1,
    id_store_variation: null,
    desc_sale_item: "Pizza G",
    quantity: 2,
    unit_price: 50,
    deleted: "N",
    choices: [
      { desc_sale_item_choice: "Calabresa", deleted: "N" },
      { desc_sale_item_choice: "Borda", deleted: "Y" },
    ],
    ...extra,
  });
  const r = agregarProdutos([
    {
      cancelada: false,
      itensSaipos: [item({}), item({ deleted: "Y" }), item({ id_sale_to: 9 })],
    },
    { cancelada: true, itensSaipos: [item({})] },
    { cancelada: false, itensSaipos: null },
  ]);
  assert.deepEqual(r.produtos, [
    { id: "1:", nome: "Pizza G", quantidade: 2, centavos: 10000 },
  ]);
  assert.deepEqual(r.escolhas, [{ nome: "Calabresa", quantidade: 2 }]);
  assert.equal(r.comItens, 1);
});

test("tamanhos do mesmo produto não se misturam, com ou sem variação gravada", () => {
  const item = (nome: string, variacao?: string) => ({
    id_store_item: 1,
    ...(variacao ? { id_store_variation: variacao } : {}),
    desc_sale_item: nome,
    quantity: 1,
    unit_price: 50,
    deleted: "N",
  });
  const novo = agregarProdutos([
    {
      cancelada: false,
      itensSaipos: [
        item("Pizza Pequena", "10"),
        item("Pizza Grande", "11"),
        // Nome do parceiro diferente, mesma variação: é o mesmo produto.
        item("Pizza G iFood", "11"),
      ],
    },
  ]);
  assert.deepEqual(
    novo.produtos.map((p) => [p.nome, p.quantidade]),
    [
      ["Pizza Grande", 2],
      ["Pizza Pequena", 1],
    ],
  );
  assert.equal(novo.vendasSemVariacao, 0);
  const antigo = agregarProdutos([
    {
      cancelada: false,
      itensSaipos: [item("Pizza Pequena"), item("Pizza Grande")],
    },
  ]);
  assert.equal(antigo.produtos.length, 2);
  assert.equal(antigo.vendasSemVariacao, 1);
});

test("tempo de status usa só durações medidas", () => {
  const r = agregarStatus([
    {
      historicoSaipos: [
        { desc_store_sale_status: "Cozinha", duration_time_seconds: 600 },
        { desc_store_sale_status: "Cozinha", duration_time_seconds: null },
        {
          desc_store_sale_status: "Cancelado",
          desc_cancellation_reason: "Cliente desistiu",
        },
      ],
    },
    { historicoSaipos: null },
  ]);
  assert.equal(r.status[0].mediaMinutos, 10);
  assert.equal(r.status[0].passagens, 2);
  assert.equal(r.status[1].mediaMinutos, null);
  assert.equal(r.motivos[0].nome, "Cliente desistiu");
});

test("período do relatório limita 92 dias", () => {
  periodoRelatorio("2026-01-01", "2026-04-02");
  assert.throws(() => periodoRelatorio("2026-01-01", "2026-04-03"));
  assert.throws(() => periodoRelatorio("2026-01-02", "2026-01-01"));
});
