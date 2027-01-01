import assert from "node:assert/strict";
import test, { describe } from "node:test";
import type { PedidoDeAplicativo } from "@/lib/pedido-aplicativo";
import type { ProdutoPublico } from "../online/cardapio";
import {
  conciliarPedidoDeAplicativo,
  entregaDaVenda,
  maisRecente,
  observacaoDoItem,
  observacaoDoPedidoDeAplicativo,
  pagamentoDaVenda,
  produtoParaAplicativos,
  type ContasDoAplicativo,
} from "./pedido-aplicativo";
import { esquemaEntregaEntrada } from "./entrega";
import { calcularPedido, esquemaFinalizar } from "./venda";

const contas = (
  troca: Partial<ContasDoAplicativo> = {},
): ContasDoAplicativo => ({
  itensCentavos: 5000,
  outrasTaxasCentavos: 0,
  descontoCentavos: 0,
  totalCentavos: 5000,
  freteCentavos: 0,
  pagoCentavos: 5000,
  pendenteCentavos: 0,
  ...troca,
});

describe("contas do pedido de aplicativo", () => {
  test("preço igual ao do PDV não gera taxa nem desconto", () => {
    assert.deepEqual(conciliarPedidoDeAplicativo(5000, contas()), {
      ok: true,
      descontoCentavos: 0,
      taxaCentavos: 0,
      freteCentavos: 0,
      diferencaCentavos: 0,
    });
  });
  test("frete, taxa de serviço e desconto do aplicativo entram cada um no seu lugar", () => {
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({
          outrasTaxasCentavos: 300,
          descontoCentavos: 1000,
          freteCentavos: 700,
          totalCentavos: 5000,
          pagoCentavos: 0,
          pendenteCentavos: 5000,
        }),
      ),
      {
        ok: true,
        descontoCentavos: 1000,
        taxaCentavos: 300,
        freteCentavos: 700,
        diferencaCentavos: 0,
      },
    );
  });
  test("aplicativo mais barato que o PDV vira desconto e o total é o do aplicativo", () => {
    const r = conciliarPedidoDeAplicativo(
      5100,
      contas({ itensCentavos: 4500, totalCentavos: 4500, pagoCentavos: 4500 }),
    );
    assert.deepEqual(r, {
      ok: true,
      descontoCentavos: 600,
      taxaCentavos: 0,
      freteCentavos: 0,
      diferencaCentavos: -600,
    });
  });
  test("aplicativo mais caro que o PDV vira taxa, somada às outras taxas", () => {
    const r = conciliarPedidoDeAplicativo(
      5100,
      contas({
        itensCentavos: 6000,
        outrasTaxasCentavos: 200,
        freteCentavos: 700,
        totalCentavos: 6900,
        pagoCentavos: 6900,
      }),
    );
    assert.deepEqual(r, {
      ok: true,
      descontoCentavos: 0,
      taxaCentavos: 1100,
      freteCentavos: 700,
      diferencaCentavos: 900,
    });
  });
  test("o resultado sempre fecha com a conta que o PDV faz", () => {
    for (const [subtotal, c] of [
      [
        5100,
        contas({
          itensCentavos: 4500,
          totalCentavos: 4500,
          pagoCentavos: 4500,
        }),
      ],
      [
        5100,
        contas({
          itensCentavos: 6000,
          outrasTaxasCentavos: 150,
          descontoCentavos: 500,
          freteCentavos: 700,
          totalCentavos: 6350,
          pagoCentavos: 350,
          pendenteCentavos: 6000,
        }),
      ],
    ] as const) {
      const r = conciliarPedidoDeAplicativo(subtotal, c);
      assert.ok(r.ok);
      // A mesma conta de `registrarVendaNaTransacao`: o frete entra como taxa.
      const pdv = calcularPedido(
        [
          {
            id: "p",
            nome: "Produto",
            categoria: "C",
            precoCentavos: subtotal,
            codigo: "",
            grupos: [],
            semReceita: true,
          },
        ],
        [{ produtoId: "p", quantidade: 1, opcoes: [], observacao: "" }],
        r.descontoCentavos,
        r.taxaCentavos + r.freteCentavos,
      );
      assert.equal(pdv.totalCentavos, c.totalCentavos);
    }
  });
  test("recusa quando o total não fecha, por um centavo que seja", () => {
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({ totalCentavos: 5001, pagoCentavos: 5001 }),
      ),
      { ok: false },
    );
    assert.deepEqual(
      conciliarPedidoDeAplicativo(5000, contas({ freteCentavos: 700 })),
      { ok: false },
    );
  });
  test("recusa quando pago mais pendente não dá o total", () => {
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({ pagoCentavos: 4000, pendenteCentavos: 500 }),
      ),
      { ok: false },
    );
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({ pagoCentavos: 5000, pendenteCentavos: 5000 }),
      ),
      { ok: false },
    );
  });
  test("recusa desconto maior que o subtotal do PDV e total zerado", () => {
    // Desconto de 6000 sobre 5000 de itens, compensado por taxa: o PDV não aceita.
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({
          descontoCentavos: 6000,
          outrasTaxasCentavos: 2000,
          totalCentavos: 1000,
          pagoCentavos: 1000,
        }),
      ),
      { ok: false },
    );
    assert.deepEqual(
      conciliarPedidoDeAplicativo(
        5000,
        contas({ descontoCentavos: 5000, totalCentavos: 0, pagoCentavos: 0 }),
      ),
      { ok: false },
    );
  });
  test("recusa valor negativo, quebrado, não numérico ou fora do limite", () => {
    for (const ruim of [-1, 10.5, Number.NaN, Infinity, 100_000_001, "5000"])
      for (const campo of [
        "itensCentavos",
        "outrasTaxasCentavos",
        "descontoCentavos",
        "totalCentavos",
        "freteCentavos",
        "pagoCentavos",
        "pendenteCentavos",
      ] as const)
        assert.deepEqual(
          conciliarPedidoDeAplicativo(
            5000,
            contas({ [campo]: ruim as unknown as number }),
          ),
          { ok: false },
          `${campo}=${String(ruim)}`,
        );
    assert.deepEqual(conciliarPedidoDeAplicativo(-5, contas()), { ok: false });
  });
});

describe("pagamento da venda", () => {
  test("todo pago vira venda concluída, e dinheiro nunca entra na gaveta", () => {
    assert.deepEqual(
      pagamentoDaVenda({ pendenteCentavos: 0, forma: "CREDITO" }, 5000),
      {
        pagamentoPendente: false,
        pagamentos: [{ forma: "CREDITO", valorCentavos: 5000 }],
      },
    );
    assert.deepEqual(
      pagamentoDaVenda({ pendenteCentavos: 0, forma: "DINHEIRO" }, 5000),
      {
        pagamentoPendente: false,
        pagamentos: [{ forma: "PIX", valorCentavos: 5000 }],
      },
    );
  });
  test("qualquer valor a receber deixa a venda pendente, sem pagamento lançado", () => {
    assert.deepEqual(
      pagamentoDaVenda({ pendenteCentavos: 1, forma: "PIX" }, 5000),
      {
        pagamentoPendente: true,
        pagamentos: [],
      },
    );
  });
});

const pedido = (
  troca: Partial<PedidoDeAplicativo> = {},
): PedidoDeAplicativo => ({
  chave: "7c0e4c9e-8c0a-5d0e-9f55-0d3b6a7f2a11",
  origem: "Aplicativo Fictício",
  numeroOrigem: "A-123",
  modalidade: "ENTREGA",
  cliente: { nome: "Maria Sobrenome", telefone: "(84) 98888-7777" },
  entrega: {
    endereco: {
      logradouro: "Rua do Cliente",
      numero: "10",
      complemento: "",
      bairro: "Centro",
      cidade: "Mossoró",
      uf: "rn",
      cep: "59600-000",
      referencia: "Portão azul",
    },
    freteCentavos: 700,
    prazoMinutos: 45,
  },
  itens: [{ produtoId: "p", quantidade: 1, opcoes: [], observacao: "" }],
  itensCentavos: 5000,
  outrasTaxasCentavos: 0,
  descontoCentavos: 0,
  totalCentavos: 5700,
  pagamento: {
    pagoCentavos: 5700,
    pendenteCentavos: 0,
    forma: "CREDITO",
    descricao: "Crédito Visa",
    trocoParaCentavos: null,
  },
  observacao: "Tocar a campainha",
  ...troca,
});

describe("observação da venda", () => {
  test("pago no aplicativo", () => {
    assert.equal(
      observacaoDoPedidoDeAplicativo(pedido(), 0),
      "Aplicativo Fictício nº A-123. Aceito automaticamente. Pago no aplicativo (Crédito Visa). Tocar a campainha",
    );
  });
  test("a cobrar na entrega, com troco", () => {
    assert.equal(
      observacaoDoPedidoDeAplicativo(
        pedido({
          pagamento: {
            pagoCentavos: 0,
            pendenteCentavos: 5700,
            forma: "DINHEIRO",
            descricao: "Dinheiro",
            trocoParaCentavos: 10000,
          },
          observacao: "",
        }),
        0,
      ),
      "Aplicativo Fictício nº A-123. Aceito automaticamente. Cobrar na entrega: R$ 57,00 (Dinheiro), troco para R$ 100,00.",
    );
  });
  test("a cobrar na retirada, sem descrição da forma", () => {
    assert.equal(
      observacaoDoPedidoDeAplicativo(
        pedido({
          modalidade: "RETIRADA",
          pagamento: {
            pagoCentavos: 0,
            pendenteCentavos: 5000,
            forma: "PIX",
            descricao: "  ",
            trocoParaCentavos: null,
          },
          observacao: "",
        }),
        0,
      ),
      "Aplicativo Fictício nº A-123. Aceito automaticamente. Cobrar na retirada: R$ 50,00.",
    );
  });
  test("pago em parte mostra o que já entrou e o que falta", () => {
    assert.match(
      observacaoDoPedidoDeAplicativo(
        pedido({
          pagamento: {
            pagoCentavos: 2000,
            pendenteCentavos: 3700,
            forma: "PIX",
            descricao: "Vale",
            trocoParaCentavos: null,
          },
        }),
        0,
      ),
      /Já pago no aplicativo: R\$ 20,00\. Cobrar na entrega: R\$ 37,00\. Tocar/,
    );
  });
  test("avisa a diferença de preço, para mais ou para menos, sem sinal", () => {
    assert.match(
      observacaoDoPedidoDeAplicativo(pedido(), -600),
      /Preço do aplicativo difere do PDV em R\$ 6,00\. Tocar/,
    );
    assert.match(
      observacaoDoPedidoDeAplicativo(pedido(), 1234),
      /difere do PDV em R\$ 12,34\./,
    );
  });
  test("cabe no limite da venda e não leva nome nem telefone do cliente", () => {
    const longa = observacaoDoPedidoDeAplicativo(
      pedido({
        origem: "O".repeat(300),
        numeroOrigem: "9".repeat(300),
        observacao: "x".repeat(2000),
      }),
      -1,
    );
    assert.ok(longa.length <= 500);
    assert.match(longa, /Aceito automaticamente\. Pago no aplicativo/);
    assert.match(longa, /difere do PDV/);
    const texto = observacaoDoPedidoDeAplicativo(pedido(), 0);
    assert.ok(!texto.includes("Maria"));
    assert.ok(!texto.includes("8888"));
  });
  test("a observação do item é cortada em 140 caracteres", () => {
    assert.equal(observacaoDoItem("  sem   cebola "), "sem cebola");
    assert.equal(observacaoDoItem("y".repeat(500)).length, 140);
  });
  test("o texto montado passa pelo esquema da venda", () => {
    const r = esquemaFinalizar.safeParse({
      chave: pedido().chave,
      caixaId: "caixa",
      modalidade: "ENTREGA",
      entrega: entregaDaVenda(pedido()),
      observacao: observacaoDoPedidoDeAplicativo(
        pedido({ observacao: "z".repeat(900) }),
        5,
      ),
      itens: [
        {
          produtoId: "p",
          quantidade: 1,
          opcoes: [],
          observacao: observacaoDoItem("w".repeat(300)),
        },
      ],
      descontoCentavos: 0,
      taxaCentavos: 0,
      ...pagamentoDaVenda(pedido().pagamento, 5700),
    });
    assert.equal(r.success, true);
  });
});

describe("entrega da venda", () => {
  test("monta a entrega com a taxa do aplicativo como frete manual", () => {
    const e = entregaDaVenda(pedido());
    assert.ok(e);
    const lida = esquemaEntregaEntrada.parse(e);
    assert.equal(lida.destinatario, "Maria Sobrenome");
    assert.equal(lida.telefone, "84988887777");
    assert.equal(lida.endereco.uf, "RN");
    assert.equal(lida.endereco.cep, "59600000");
    assert.equal(lida.freteCentavos, 700);
    assert.equal(lida.prazoMinutos, 45);
    assert.equal(
      lida.motivoFreteManual,
      "Taxa do aplicativo Aplicativo Fictício",
    );
    assert.equal(lida.areaId, undefined);
  });
  test("telefone ilegível vai em branco e nome curto vira genérico", () => {
    const e = entregaDaVenda(
      pedido({ cliente: { nome: "M", telefone: "0800 ramal 12" } }),
    );
    assert.equal(e?.telefone, "");
    assert.equal(e?.destinatario, "Cliente do aplicativo");
    assert.equal(
      entregaDaVenda(pedido({ cliente: { nome: "Ana", telefone: "123" } }))
        ?.telefone,
      "",
    );
  });
  test("CEP torto, número vazio e prazo fora da faixa não seguram o pedido", () => {
    const base = pedido().entrega!;
    const e = entregaDaVenda(
      pedido({
        entrega: {
          ...base,
          endereco: { ...base.endereco, cep: "596", numero: " " },
          prazoMinutos: 5000,
        },
      }),
    );
    assert.equal(e?.endereco.cep, "");
    assert.equal(e?.endereco.numero, "S/N");
    assert.equal(e?.prazoMinutos, 1440);
    assert.equal(
      entregaDaVenda(pedido({ entrega: { ...base, prazoMinutos: 0 } }))
        ?.prazoMinutos,
      1,
    );
  });
  test("endereço que o PDV não consegue ler devolve nulo", () => {
    const base = pedido().entrega!;
    for (const endereco of [
      { ...base.endereco, uf: "XX" },
      { ...base.endereco, logradouro: "" },
      { ...base.endereco, bairro: "" },
      { ...base.endereco, cidade: "" },
      { ...base.endereco, numero: "1".repeat(30) },
    ])
      assert.equal(
        entregaDaVenda(pedido({ entrega: { ...base, endereco } })),
        null,
      );
    assert.equal(
      entregaDaVenda(pedido({ entrega: { ...base, freteCentavos: -1 } })),
      null,
    );
    assert.equal(entregaDaVenda(pedido({ entrega: undefined })), null);
  });
});

test("o produto para aplicativos leva só o que o contrato pede", () => {
  const publico: ProdutoPublico = {
    id: "p",
    nome: "Pizza grande",
    descricao: "Oito fatias",
    foto: "arquivo-1",
    precoCentavos: 4800,
    baseCentavos: 0,
    aPartir: true,
    emFalta: false,
    grupos: [
      {
        id: "sab",
        nome: "Escolha seu sabor",
        minimo: 1,
        maximo: 2,
        calculo: "MEDIA",
        opcoes: [
          {
            id: "cal",
            nome: "Calabresa",
            precoCentavos: 4800,
            descricao: "",
            foto: null,
            emFalta: true,
          },
        ],
      },
    ],
  };
  assert.deepEqual(produtoParaAplicativos(publico), {
    id: "p",
    nome: "Pizza grande",
    descricao: "Oito fatias",
    foto: "arquivo-1",
    baseCentavos: 0,
    emFalta: false,
    grupos: [
      {
        id: "sab",
        nome: "Escolha seu sabor",
        minimo: 1,
        maximo: 2,
        calculo: "MEDIA",
        opcoes: [
          {
            id: "cal",
            nome: "Calabresa",
            precoCentavos: 4800,
            descricao: "",
            foto: null,
            emFalta: true,
          },
        ],
      },
    ],
  });
});

test("a data do cardápio é a mais recente das que existem", () => {
  const agora = new Date("2026-12-31T12:00:00Z");
  const a = new Date("2026-12-01T00:00:00Z");
  const b = new Date("2026-12-20T00:00:00Z");
  assert.equal(
    maisRecente([a, null, b, undefined], agora).getTime(),
    b.getTime(),
  );
  assert.equal(
    maisRecente([null, undefined], agora).getTime(),
    agora.getTime(),
  );
  assert.equal(
    maisRecente([new Date(Number.NaN)], agora).getTime(),
    agora.getTime(),
  );
});
