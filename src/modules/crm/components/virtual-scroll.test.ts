import assert from "node:assert/strict";
import test from "node:test";
import {
  afterResize,
  afterScroll,
  type ScrollPosition,
} from "./virtual-scroll";

const lendoUltima: ScrollPosition = {
  conversationId: "conversa-bia",
  nearBottom: true,
  width: 411,
  height: 540,
};
// Conversa comprida, parada na última mensagem.
const inteira = {
  clientWidth: 411,
  clientHeight: 540,
  scrollHeight: 2244,
  scrollTop: 1704,
};
// O pedido abriu ao lado: o texto quebra em mais linhas e o navegador ajusta a
// rolagem sozinho, sem ninguém ter mexido.
const estreita = {
  clientWidth: 363,
  clientHeight: 457,
  scrollHeight: 2265,
  scrollTop: 1636,
};

test("rolagem causada pela mudança de tamanho não conta como a pessoa subindo", () => {
  const position = afterScroll(lendoUltima, estreita);
  assert.equal(position.nearBottom, true);
  assert.equal(afterResize(position, estreita).nearBottom, true);
});

test("quem subiu para ler uma mensagem antiga continua nela", () => {
  const position = afterScroll(lendoUltima, { ...inteira, scrollTop: 600 });
  assert.equal(position.nearBottom, false);
  assert.equal(afterResize(position, estreita).nearBottom, false);
});

test("depois do ajuste a rolagem da pessoa volta a valer", () => {
  const ajustada = afterResize(lendoUltima, estreita);
  const subiu = afterScroll(ajustada, { ...estreita, scrollTop: 600 });
  assert.equal(subiu.nearBottom, false);
  const desceu = afterScroll(subiu, { ...estreita, scrollTop: 1800 });
  assert.equal(desceu.nearBottom, true);
});
