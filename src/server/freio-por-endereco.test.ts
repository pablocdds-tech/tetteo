import assert from "node:assert/strict";
import { test } from "node:test";
import { criarFreio } from "./freio-por-endereco";

const de = (ip: string) =>
  new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` });

test("freio conta por endereço e por tipo, e solta quando a janela passa", () => {
  const passou = criarFreio({
    ler: { maximo: 2, janelaMs: 1000 },
    enviar: { maximo: 1, janelaMs: 1000 },
  });
  assert.equal(passou("ler", de("1.1.1.1"), 0), false);
  assert.equal(passou("ler", de("1.1.1.1"), 10), false);
  assert.equal(passou("ler", de("1.1.1.1"), 20), true);
  assert.equal(passou("ler", de("2.2.2.2"), 20), false);
  assert.equal(passou("enviar", de("1.1.1.1"), 20), false);
  assert.equal(passou("ler", de("1.1.1.1"), 1021), false);
});
