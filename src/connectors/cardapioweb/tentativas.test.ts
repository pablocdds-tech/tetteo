import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classesDeCotaCw,
  classificarFalhaCw,
  consumirCotaCw,
  esperaCw,
  pausaDoDisjuntorCw,
} from "./tentativas";

test("espera cresce de forma exponencial, com variação e teto", () => {
  assert.equal(
    esperaCw(0, () => 1),
    30_000,
  );
  assert.equal(
    esperaCw(0, () => 0),
    15_000,
  );
  assert.equal(
    esperaCw(2, () => 1),
    120_000,
  );
  assert.equal(
    esperaCw(50, () => 1),
    30 * 60_000,
  );
});

test("disjuntor: 429 pausa três minutos; falhas seguidas alongam a pausa", () => {
  assert.equal(pausaDoDisjuntorCw(1, true), 180_000);
  assert.equal(pausaDoDisjuntorCw(1), 30_000);
  assert.equal(pausaDoDisjuntorCw(3), 60_000);
  assert.equal(pausaDoDisjuntorCw(5), 240_000);
  assert.equal(pausaDoDisjuntorCw(99), 30 * 60_000);
});

test("criação de pedido nunca é repetida às cegas", () => {
  // Timeout, 5xx ou resposta ilegível depois do envio: resultado desconhecido.
  for (const codigo of ["rede", "indisponivel", "contrato", "interno"])
    assert.equal(classificarFalhaCw(codigo, true), "incerta");
  assert.equal(
    classificarFalhaCw("validacao", true, ["Order already exists"]),
    "reconciliar",
  );
  assert.equal(
    classificarFalhaCw("validacao", true, [
      "Customer phone must have a valid format",
    ]),
    "definitiva",
  );
  assert.equal(classificarFalhaCw("limite", true), "repetir");
  assert.equal(classificarFalhaCw("reconectar", true), "pausar");
  assert.equal(classificarFalhaCw("escopo", true), "pausar");
  // Ação de status é replanejada pelo status remoto: pode repetir.
  assert.equal(classificarFalhaCw("rede", false), "repetir");
  assert.equal(classificarFalhaCw("transicao", false), "definitiva");
});

test("cada chamada consome a cota geral e a da sua classe", () => {
  assert.deepEqual(classesDeCotaCw("GET", "/api/partner/v1/orders/9"), [
    "geral",
  ]);
  assert.deepEqual(classesDeCotaCw("GET", "/api/partner/v1/merchant"), [
    "geral",
    "loja",
  ]);
  assert.deepEqual(classesDeCotaCw("GET", "/api/partner/v1/catalog"), [
    "geral",
    "catalogo",
  ]);
  assert.deepEqual(
    classesDeCotaCw("GET", "/api/partner/v1/orders/history?page=2"),
    ["geral", "historico"],
  );
  assert.deepEqual(classesDeCotaCw("POST", "/api/partner/v1/catalog/items"), [
    "geral",
    "gestaoCatalogo",
  ]);
  assert.deepEqual(
    classesDeCotaCw("GET", "/api/partner/v1/merchant/payment_methods"),
    ["geral"],
  );
});

test("cota usa 80% do limite oficial e reabre quando a janela termina", () => {
  let janela = null as { inicio: number; usados: number } | null;
  for (let i = 0; i < 4; i++) {
    const r = consumirCotaCw(janela, "historico", 1000 + i);
    assert.equal(r.esperarMs, 0);
    janela = r.janela;
  }
  const cheia = consumirCotaCw(janela, "historico", 2000);
  assert.equal(cheia.esperarMs, 59_000);
  assert.equal(cheia.janela.usados, 4);
  const nova = consumirCotaCw(janela, "historico", 61_001);
  assert.equal(nova.esperarMs, 0);
  assert.deepEqual(nova.janela, { inicio: 61_001, usados: 1 });
});
