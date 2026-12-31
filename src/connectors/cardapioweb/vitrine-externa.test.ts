import assert from "node:assert/strict";
import test from "node:test";
import { baixarFotoCw, traduzirVitrineCw } from "./vitrine-externa";

const RAIZ = "https://storage.googleapis.com/prod-cardapio-web/uploads/";
const VAZIA = `${RAIZ}subitem/image/1/item_no_image-a8c57261.png`;
const opcao = (name: string, extra: object = {}) => ({
  id: 1,
  name,
  status: "ACTIVE",
  price: 0,
  ...extra,
});
const catalogo = (items: object[]) => ({
  categories: [{ id: 1, name: "Pizzas", status: "ACTIVE", items }],
});

test("traz descrição e foto do produto e de cada sabor, sem repetir o sabor", () => {
  const sabores = {
    option_groups: [
      {
        options: [
          opcao("CALABRESA", {
            description: "Calabresa,  cebola\nfininha",
            image: { image_url: VAZIA },
          }),
          opcao("ALHO", { image: { image_url: `${RAIZ}subitem/alho.JPG` } }),
        ],
      },
    ],
  };
  assert.deepEqual(
    traduzirVitrineCw(
      catalogo([
        {
          id: 7,
          name: "Grande",
          status: "ACTIVE",
          description: "8 fatias",
          image: { image_url: `${RAIZ}item/g.jpg` },
          ...sabores,
        },
        { id: 8, name: "Média", status: "ACTIVE", ...sabores },
      ]),
    ),
    [
      {
        de: { origem: "cardapioweb:7" },
        descricao: "8 fatias",
        foto: `${RAIZ}item/g.jpg`,
      },
      {
        de: { opcao: "CALABRESA" },
        descricao: "Calabresa, cebola fininha",
        foto: null,
      },
      { de: { opcao: "ALHO" }, descricao: "", foto: `${RAIZ}subitem/alho.JPG` },
    ],
  );
});

test("foto fora do depósito do Cardápio Web é ignorada", () => {
  for (const image_url of [
    "http://storage.googleapis.com/prod-cardapio-web/uploads/a.jpg",
    "https://storage.googleapis.com/outro/uploads/a.jpg",
    `${RAIZ}../../outro/a.jpg`,
    "https://169.254.169.254/latest",
    "não é endereço",
  ])
    assert.deepEqual(
      traduzirVitrineCw(
        catalogo([
          { id: 7, name: "Grande", status: "ACTIVE", image: { image_url } },
        ]),
      ),
      [],
      image_url,
    );
});

test("arquivo que não é cardápio devolve nulo", () => {
  assert.equal(traduzirVitrineCw({ outra: "coisa" }), null);
  assert.equal(traduzirVitrineCw(null), null);
});

test("baixa a foto sem seguir desvio e com limite de tamanho", async () => {
  const pedidos: RequestInit[] = [];
  const servir =
    (corpo: Uint8Array<ArrayBuffer> | null, status = 200): typeof fetch =>
    async (_url, opcoes) => {
      pedidos.push(opcoes!);
      return new Response(corpo, { status });
    };
  const url = `${RAIZ}item/g.jpg`;
  assert.deepEqual(
    await baixarFotoCw(url, servir(new Uint8Array([1, 2, 3])), 3),
    new Uint8Array([1, 2, 3]),
  );
  assert.equal(pedidos[0].redirect, "error");
  assert.equal(
    await baixarFotoCw(url, servir(new Uint8Array(4)), 3),
    null,
    "passou do limite",
  );
  assert.equal(await baixarFotoCw(url, servir(null, 404), 3), null);
  assert.equal(
    await baixarFotoCw(
      url,
      async () => {
        throw new TypeError("rede");
      },
      3,
    ),
    null,
  );
  assert.equal(
    await baixarFotoCw(
      "https://exemplo.invalid/a.jpg",
      servir(new Uint8Array(1)),
    ),
    null,
    "endereço de fora nem é chamado",
  );
  assert.equal(pedidos.length, 3);
});
