import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ProdutoPdv } from "../types";
import { montarCardapio } from "./cardapio";
import { conferirItensOnline, esquemaPedidoOnline } from "./pedido";
import {
  alternarOpcao,
  corpoDoPedido,
  erroNosDados,
  faltaEscolher,
  freteDoBairro,
  limparSacola,
  porNaSacola,
  precoDaEscolha,
  resumoDaSacola,
  tamanhoDaPizza,
  trocarTamanho,
  type DadosDoCliente,
} from "./sacola";

const catalogo: ProdutoPdv[] = [
  {
    id: "g",
    nome: "Pizza Grande 8 Fatias",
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
          { id: "fra", nome: "FRANGO", precoCentavos: 5401 },
          { id: "nor", nome: "NORDESTINA", precoCentavos: 6000 },
        ],
      },
      {
        id: "bor",
        nome: "BORDA RECHEADA",
        minimo: 0,
        maximo: 1,
        calculo: "SOMA",
        opcoes: [
          { id: "cat", nome: "CATUPIRY", precoCentavos: 1200 },
          { id: "che", nome: "CHEDDAR", precoCentavos: 1000 },
        ],
      },
    ],
  },
  {
    id: "coca",
    nome: "Coca",
    categoria: "Bebidas",
    precoCentavos: 700,
    codigo: "",
    grupos: [],
  },
];
const montar = (emFalta: string[] = []) =>
  montarCardapio({
    produtos: catalogo,
    categorias: [],
    destaques: [],
    emFalta,
    vitrine: [],
  });
const cardapio = montar();
const pizza = cardapio.categorias
  .flatMap((c) => c.produtos)
  .find((p) => p.id === "g")!;
const item = (opcoes: string[], quantidade = 1, produtoId = "g") => ({
  produtoId,
  quantidade,
  opcoes,
  observacao: "",
});

describe("montar o item", () => {
  test("terceiro sabor troca o mais antigo; borda é uma só", () => {
    const [sabor, borda] = pizza.grupos;
    let e = alternarOpcao(sabor, [], "cal");
    e = alternarOpcao(borda, e, "cat");
    e = alternarOpcao(sabor, e, "fra");
    assert.deepEqual(e, ["cal", "cat", "fra"]);
    assert.deepEqual(alternarOpcao(sabor, e, "nor"), ["cat", "fra", "nor"]);
    assert.deepEqual(alternarOpcao(borda, e, "che"), ["cal", "fra", "che"]);
    assert.deepEqual(alternarOpcao(sabor, e, "cal"), ["cat", "fra"]);
  });
  test("escolha única e obrigatória não fica vazia ao tocar de novo", () => {
    const unico = { ...pizza.grupos[0], maximo: 1 };
    assert.deepEqual(alternarOpcao(unico, ["cal"], "cal"), ["cal"]);
    assert.deepEqual(alternarOpcao(unico, ["cal"], "fra"), ["fra"]);
  });
  test("o preço da tela é o mesmo que o servidor calcula", () => {
    assert.equal(precoDaEscolha(pizza, []), 0);
    for (const opcoes of [["cal"], ["cal", "fra"], ["fra", "nor", "cat"]]) {
      const itens = [item(opcoes, 3)];
      assert.equal(
        resumoDaSacola(cardapio, itens).subtotalCentavos,
        conferirItensOnline(catalogo, itens, [], []).subtotalCentavos,
      );
    }
  });
  test("trocar o tamanho leva os sabores junto, até onde cabem", () => {
    const pequena = {
      ...pizza,
      id: "p",
      grupos: [
        {
          ...pizza.grupos[0],
          maximo: 1,
          opcoes: pizza.grupos[0].opcoes
            .filter((o) => o.id !== "nor")
            .map((o) => ({ ...o, id: `p-${o.id}` })),
        },
      ],
    };
    assert.deepEqual(trocarTamanho(pizza, pequena, ["cal", "fra", "cat"]), [
      "p-cal",
    ]);
    assert.deepEqual(trocarTamanho(pizza, pequena, ["nor", "fra"]), ["p-fra"]);
    assert.deepEqual(trocarTamanho(pequena, pizza, ["p-fra"]), ["fra"]);
  });
  test("diz o que falta escolher", () => {
    assert.equal(faltaEscolher(pizza, ["cat"])?.id, "sab");
    assert.equal(faltaEscolher(pizza, ["cal"]), null);
  });
});

test("sacola guardada perde só o que não dá mais para pedir", () => {
  const guardada = [
    item(["cal"]),
    item(["fra"]),
    item([], 2, "coca"),
    item([], 1, "sumiu"),
    item(["cal", "fra", "nor"]),
  ];
  const r = limparSacola(montar(["opcao:frango"]), guardada);
  assert.deepEqual(r.itens, [item(["cal"]), item([], 2, "coca")]);
  assert.equal(r.tirados, 3);
  assert.deepEqual(limparSacola(cardapio, "lixo"), { itens: [], tirados: 0 });
  assert.deepEqual(
    limparSacola(cardapio, [{ produtoId: "g" }, null, item(["cal"], 99)]),
    { itens: [], tirados: 3 },
  );
});

test("item igual soma na mesma linha, sem passar do limite", () => {
  const um = [item(["cal", "fra"])];
  assert.deepEqual(porNaSacola(um, item(["fra", "cal"], 2)), [
    item(["cal", "fra"], 3),
  ]);
  assert.equal(porNaSacola(um, item(["cal"])).length, 2);
  assert.equal(
    porNaSacola(um, { ...item(["cal", "fra"]), observacao: "sem cebola" })
      .length,
    2,
  );
  assert.equal(
    porNaSacola([item([], 19, "coca")], item([], 5, "coca"))[0].quantidade,
    20,
  );
});

test("lê o tamanho no nome da pizza", () => {
  assert.deepEqual(tamanhoDaPizza("Pizza Média 6 Fatias (até 2 sabores)"), {
    curto: "Média",
    fatias: 6,
  });
  assert.deepEqual(tamanhoDaPizza("Pizza da casa"), {
    curto: "Pizza da casa",
    fatias: null,
  });
});

test("frete sai do bairro da lista ou do resto da cidade", () => {
  const cobertura = {
    bairros: [{ nome: "Centro", freteCentavos: 600, prazoMinutos: 30 }],
    outros: { cidade: "Mossoró", freteCentavos: 1400, prazoMinutos: 60 },
  };
  assert.equal(freteDoBairro(cobertura, " centro ")?.freteCentavos, 600);
  assert.equal(freteDoBairro(cobertura, "Longe")?.freteCentavos, 1400);
  assert.equal(freteDoBairro(cobertura, ""), null);
  assert.equal(freteDoBairro({ ...cobertura, outros: null }, "Longe"), null);
});

describe("corpo enviado", () => {
  const dados: DadosDoCliente = {
    nome: " Maria ",
    telefone: "(84) 98888-7777",
    modalidade: "ENTREGA",
    logradouro: "Rua A",
    numero: "1",
    complemento: "",
    bairro: "Centro",
    referencia: "",
    pagamento: "DINHEIRO",
    troco: "100",
    observacao: "",
  };
  const codigo = "A".repeat(43);
  test("passa pela validação do servidor, com troco em centavos", () => {
    const corpo = corpoDoPedido(codigo, dados, [item(["cal"])], 5400);
    const lido = esquemaPedidoOnline.parse(corpo);
    assert.equal(lido.trocoParaCentavos, 10000);
    assert.equal(lido.endereco?.bairro, "Centro");
    assert.equal(lido.nome, "Maria");
  });
  test("retirada não leva endereço e cartão não leva troco", () => {
    const lido = esquemaPedidoOnline.parse(
      corpoDoPedido(
        codigo,
        { ...dados, modalidade: "RETIRADA", pagamento: "CREDITO" },
        [item(["cal"])],
        4800,
      ),
    );
    assert.equal(lido.endereco, undefined);
    assert.equal(lido.trocoParaCentavos, undefined);
  });
  test("aponta o primeiro campo que falta, na ordem da tela", () => {
    const cobertura = {
      bairros: [{ nome: "Centro", freteCentavos: 600, prazoMinutos: 30 }],
      outros: null,
    };
    const ver = (troca: Partial<DadosDoCliente>) =>
      erroNosDados({ ...dados, ...troca }, cobertura, 5400)?.campo ?? null;
    assert.equal(ver({}), null);
    assert.equal(ver({ bairro: "", logradouro: "" }), "bairro");
    assert.equal(ver({ bairro: "Longe" }), "bairro");
    assert.equal(ver({ logradouro: "" }), "logradouro");
    assert.equal(ver({ numero: " " }), "numero");
    assert.equal(ver({ modalidade: "RETIRADA", numero: "" }), null);
    assert.equal(ver({ nome: "M" }), "nome");
    assert.equal(ver({ telefone: "8888" }), "telefone");
    assert.equal(ver({ troco: "50" }), "troco");
    assert.equal(ver({ troco: "50", pagamento: "PIX" }), null);
    assert.equal(ver({ pagamento: "" }), "pagamento");
  });
  test("troco aceita vírgula e vazio quer dizer sem troco", () => {
    const com = (troco: string) =>
      corpoDoPedido(codigo, { ...dados, troco }, [item(["cal"])], 4800)
        .trocoParaCentavos;
    assert.equal(com("60,50"), 6050);
    assert.equal(com("R$ 1.100,00"), 110000);
    assert.equal(com(""), undefined);
  });
});
