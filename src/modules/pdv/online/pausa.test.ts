import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { avisoDaPausa, escolhaDePausa } from "./pausa";

describe("pausa dos pedidos online", () => {
  test("escolha feita antes de a tela carregar chega vazia e não envia nada", () => {
    assert.equal(escolhaDePausa(""), null);
    assert.equal(escolhaDePausa("0"), null);
    assert.equal(escolhaDePausa("abc"), null);
  });
  test("tempo escolhido vira minutos", () => {
    assert.equal(escolhaDePausa("30"), 30);
    assert.equal(escolhaDePausa("HOJE"), "HOJE");
  });
  test("o aviso conta o que ficou gravado, não o que foi pedido", () => {
    assert.match(avisoDaPausa("2026-12-31T20:00:00.000Z"), /^Pedidos pausados/);
    assert.match(avisoDaPausa(null), /^Pedidos liberados/);
  });
});
