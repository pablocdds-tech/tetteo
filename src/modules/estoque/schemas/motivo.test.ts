import assert from "node:assert/strict";
import { test } from "node:test";

import { contouAContagem, exigirMotivo, motivoBasta } from "./motivo";

test("o motivo precisa de umas poucas palavras, e espaço não conta", () => {
  assert.equal(motivoBasta("    "), false);
  assert.equal(motivoBasta(" ok  "), false);
  assert.equal(motivoBasta("sozinho no turno"), true);
  assert.equal(
    exigirMotivo("  sozinho no turno ", "o motivo"),
    "sozinho no turno",
  );
  assert.throws(() => exigirMotivo("", "o motivo"), /Escreva o motivo/);
  assert.throws(() => exigirMotivo("a".repeat(401), "o motivo"), /400 letras/);
});

test("contou quem enviou, e quem contou um item que seja", () => {
  const itens = [{ contadoPorId: "ana" }, { contadoPorId: null }];
  assert.equal(contouAContagem("ana", { enviadaPorId: null, itens }), true);
  assert.equal(contouAContagem("bia", { enviadaPorId: "bia", itens }), true);
  assert.equal(contouAContagem("rui", { enviadaPorId: "bia", itens }), false);
  assert.equal(
    contouAContagem("rui", { enviadaPorId: null, itens: [] }),
    false,
  );
});
