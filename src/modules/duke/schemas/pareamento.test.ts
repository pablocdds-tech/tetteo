import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assinaturasIguais,
  codigoNaMensagem,
  MAXIMO_DE_TENTATIVAS,
  novoCodigo,
  VALIDADE_DO_CODIGO_MS,
} from "./pareamento";

describe("o código de pareamento", () => {
  it("vale 10 minutos e aguenta 5 tentativas erradas", () => {
    assert.equal(VALIDADE_DO_CODIGO_MS, 600_000);
    assert.equal(MAXIMO_DE_TENTATIVAS, 5);
  });

  it("tem sempre 6 dígitos, com zeros à esquerda", () => {
    assert.equal(
      novoCodigo(() => 0),
      "000000",
    );
    assert.equal(
      novoCodigo(() => 42),
      "000042",
    );
    assert.equal(
      novoCodigo(() => 999_999),
      "999999",
    );
    let pedido: [number, number] | null = null;
    novoCodigo((minimo, maximo) => {
      pedido = [minimo, maximo];
      return 7;
    });
    assert.deepEqual(pedido, [0, 1_000_000]);
    for (let i = 0; i < 50; i++) assert.match(novoCodigo(), /^\d{6}$/);
  });

  it("só é código a mensagem que é os 6 dígitos e nada mais", () => {
    assert.equal(codigoNaMensagem("123456"), "123456");
    assert.equal(codigoNaMensagem("  123456\n"), "123456");
    assert.equal(codigoNaMensagem("123 456"), "123456");
    assert.equal(codigoNaMensagem("123-456"), "123456");
    for (const naoEh of [
      "",
      undefined,
      null,
      "12345",
      "1234567",
      "meu código é 123456",
      "123456 obrigado",
      "12 34 56",
      "abcdef",
    ]) {
      assert.equal(codigoNaMensagem(naoEh), null);
    }
  });

  it("compara assinaturas pelo conteúdo inteiro", () => {
    assert.equal(assinaturasIguais("abc", "abc"), true);
    assert.equal(assinaturasIguais("abc", "abd"), false);
    assert.equal(assinaturasIguais("abc", "abcd"), false);
    assert.equal(assinaturasIguais("", ""), true);
  });
});
