import assert from "node:assert/strict";
import test from "node:test";
import {
  closeOrder,
  nextSelection,
  openOrder,
  orderOf,
  type OpenOrder,
} from "./virtual-orders";

const bia: OpenOrder = {
  conversationId: "conversa-bia",
  customerId: "cliente-bia",
  customerName: "Bia",
};
const caio: OpenOrder = {
  conversationId: "conversa-caio",
  customerId: "cliente-caio",
  customerName: "Caio",
};

test("cada conversa guarda o próprio pedido", () => {
  const abertos = openOrder(openOrder([], bia), caio);
  assert.deepEqual(orderOf(abertos, "conversa-bia"), bia);
  assert.deepEqual(orderOf(abertos, "conversa-caio"), caio);
  assert.equal(orderOf(abertos, "conversa-sem-pedido"), undefined);
});

test("abrir de novo não troca o pedido que já está sendo montado", () => {
  const abertos = openOrder([bia], { ...bia, customerId: "outro-cadastro" });
  assert.deepEqual(abertos, [bia]);
});

test("fechar um pedido não mexe no das outras conversas", () => {
  assert.deepEqual(closeOrder([bia, caio], "conversa-bia"), [caio]);
});

test("conversa com pedido aberto continua escolhida quando sai da lista", () => {
  // Responder tira a conversa do filtro "Novas" no meio do pedido.
  assert.equal(
    nextSelection("conversa-bia", [{ id: "conversa-caio" }], [bia]),
    "conversa-bia",
  );
});

test("sem pedido aberto, a escolha acompanha a lista", () => {
  const lista = [{ id: "conversa-caio" }, { id: "conversa-bia" }];
  assert.equal(nextSelection("conversa-bia", lista, []), "conversa-bia");
  assert.equal(nextSelection("sumiu", lista, []), "conversa-caio");
  assert.equal(nextSelection("sumiu", [], []), "");
});
