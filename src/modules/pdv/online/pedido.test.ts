import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ProdutoPdv } from "../types";
import { chaveOpcao, chaveProduto } from "./cardapio";
import {
  conferirItensOnline,
  esquemaPedidoOnline,
  observacaoParaCozinha,
  resumirCodigo,
} from "./pedido";
import { novoCodigo } from "./codigo";

const pizza: ProdutoPdv = {
  id: "g",
  nome: "Pizza Grande",
  categoria: "Pizzas",
  precoCentavos: 0,
  codigo: "",
  grupos: [
    {
      id: "sab",
      nome: "Escolha seu sabor",
      minimo: 1,
      maximo: 2,
      calculo: "MEDIA",
      opcoes: [
        { id: "cal", nome: "CALABRESA", precoCentavos: 4800 },
        { id: "fra", nome: "FRANGO COM CATUPIRY", precoCentavos: 5400 },
      ],
    },
  ],
};
const item = (opcoes: string[], produtoId = "g") => ({
  produtoId,
  quantidade: 1,
  opcoes,
  observacao: "",
});
const base = {
  codigo: "A".repeat(43),
  nome: "Maria Fictícia",
  telefone: "(84) 99999-0000",
  modalidade: "RETIRADA",
  pagamento: "PIX",
  observacao: "",
  itens: [item(["cal"])],
  totalCentavos: 4800,
};
const endereco = {
  logradouro: "Rua Fictícia",
  numero: "10",
  complemento: "",
  bairro: "Centro",
  referencia: "",
};

describe("entrada do pedido online", () => {
  test("normaliza o telefone e completa o nono dígito", () => {
    assert.equal(esquemaPedidoOnline.parse(base).telefone, "5584999990000");
    assert.equal(
      esquemaPedidoOnline.parse({ ...base, telefone: "84 9999-0000" }).telefone,
      "5584999990000",
    );
  });
  test("recusa telefone impossível, campo a mais e quantidade absurda", () => {
    for (const troca of [
      { telefone: "123" },
      { telefone: "+1 202 555 0123" },
      { desconto: 1000 },
      { itens: [] },
      { itens: [{ ...item(["cal"]), quantidade: 21 }] },
      { itens: [{ ...item(["cal"]), precoCentavos: 1 }] },
      { nome: " " },
      { codigo: "curto" },
    ])
      assert.equal(
        esquemaPedidoOnline.safeParse({ ...base, ...troca }).success,
        false,
        JSON.stringify(troca),
      );
  });
  test("entrega exige endereço; retirada não aceita endereço", () => {
    assert.equal(
      esquemaPedidoOnline.safeParse({ ...base, modalidade: "ENTREGA" }).success,
      false,
    );
    assert.equal(
      esquemaPedidoOnline.safeParse({ ...base, endereco }).success,
      false,
    );
    assert.equal(
      esquemaPedidoOnline.safeParse({
        ...base,
        modalidade: "ENTREGA",
        endereco,
      }).success,
      true,
    );
  });
  test("troco só com dinheiro e nunca menor que o total", () => {
    assert.equal(
      esquemaPedidoOnline.safeParse({ ...base, trocoParaCentavos: 10000 })
        .success,
      false,
    );
    const dinheiro = { ...base, pagamento: "DINHEIRO" };
    assert.equal(
      esquemaPedidoOnline.safeParse({ ...dinheiro, trocoParaCentavos: 4700 })
        .success,
      false,
    );
    assert.equal(
      esquemaPedidoOnline.safeParse({ ...dinheiro, trocoParaCentavos: 10000 })
        .success,
      true,
    );
  });
});

describe("conferência dos itens", () => {
  const conferir = (
    itens = [item(["cal"])],
    emFalta: string[] = [],
    ocultas: string[] = [],
  ) => conferirItensOnline([pizza], itens, emFalta, ocultas);
  test("meio a meio cobra a média dos dois sabores", () => {
    assert.equal(conferir([item(["cal", "fra"])]).subtotalCentavos, 5100);
  });
  test("diz pelo nome o que acabou", () => {
    assert.throws(
      () => conferir(undefined, [chaveOpcao("Calabresa")]),
      /Calabresa acabou/,
    );
    assert.throws(
      () => conferir(undefined, [chaveProduto("g")]),
      /Pizza Grande acabou/,
    );
  });
  test("produto escondido ou inexistente não entra", () => {
    assert.throws(
      () => conferir(undefined, [], ["Pizzas"]),
      /saiu do cardápio/,
    );
    assert.throws(() => conferir([item([], "x")]), /saiu do cardápio/);
  });
  test("opção de outro produto e excesso de sabores são recusados", () => {
    assert.throws(() => conferir([item(["cal", "zzz"])]));
    assert.throws(() => conferir([item([])]), /Escolha seu sabor/);
  });
});

test("a cozinha recebe origem, forma de pagamento e troco, sem telefone", () => {
  const texto = observacaoParaCozinha({
    nome: "Maria Fictícia da Silva",
    modalidade: "ENTREGA",
    pagamento: "DINHEIRO",
    trocoParaCentavos: 10000,
    observacao: "Tocar a campainha",
  });
  assert.equal(
    texto,
    "Cardápio online: Maria. Pagamento na entrega: dinheiro, troco para R$ 100,00. Tocar a campainha",
  );
  assert.ok(
    observacaoParaCozinha({
      nome: "M".repeat(80),
      modalidade: "RETIRADA",
      pagamento: "PIX",
      trocoParaCentavos: null,
      observacao: "x".repeat(300),
    }).length <= 500,
  );
});
test("código de acompanhamento tem 256 bits e só o resumo é guardado", () => {
  const codigo = novoCodigo();
  assert.match(codigo, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(novoCodigo(), codigo);
  assert.match(resumirCodigo(codigo), /^[0-9a-f]{64}$/);
  assert.ok(!resumirCodigo(codigo).includes(codigo));
});
