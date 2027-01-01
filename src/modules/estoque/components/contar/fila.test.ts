import assert from "node:assert/strict";
import { test } from "node:test";

import type { EscritaDoItem } from "../../services/folha";

import {
  enfileirar,
  esperaDaTentativa,
  itensPendentes,
  retirar,
  type EscritaPendente,
} from "./fila";

function pendente(
  insumoId: string,
  chave: string,
  milesimos: number,
  base: number | null = null,
): EscritaPendente {
  const escrita: EscritaDoItem = {
    insumoId,
    chave,
    base: { milesimos: base, marcacao: null },
    acao: "CONTAR",
    parcelas: [{ apresentacaoId: null, milesimos }],
    aConfirmar: false,
    avariadoMilesimos: null,
    observacao: null,
    forcar: false,
  };
  return { contagemId: "c1", escrita, criadaEm: 1 };
}

test("PERDA DE CONEXÃO: o que foi contado fica na fila até subir", () => {
  let fila: EscritaPendente[] = [];
  fila = enfileirar(fila, pendente("mussarela", "k1", 12_000));
  fila = enfileirar(fila, pendente("calabresa", "k2", 5000));

  assert.equal(fila.length, 2);
  assert.equal(itensPendentes(fila), 2);

  // O sinal voltou e a primeira subiu.
  fila = retirar(fila, "k1");
  assert.deepEqual(
    fila.map((p) => p.escrita.insumoId),
    ["calabresa"],
  );
});

test("contou 12 e corrigiu para 14 sem sinal: sobe só o 14, uma vez", () => {
  let fila = enfileirar([], pendente("mussarela", "k1", 12_000, null));
  // A segunda escrita acha que a base é 12 — o que o APARELHO mostrava.
  fila = enfileirar(fila, pendente("mussarela", "k2", 14_000, 12_000));

  assert.equal(fila.length, 1);
  assert.equal(fila[0].escrita.chave, "k2");
  assert.equal(fila[0].escrita.parcelas[0].milesimos, 14_000);
  // Mas o servidor nunca viu o 12: a base que vale é a da primeira.
  assert.equal(fila[0].escrita.base.milesimos, null);
});

test("a escrita que está subindo não é substituída", () => {
  let fila = enfileirar([], pendente("mussarela", "k1", 12_000, null));
  fila = enfileirar(fila, pendente("mussarela", "k2", 14_000, 12_000), "k1");

  assert.deepEqual(
    fila.map((p) => p.escrita.chave),
    ["k1", "k2"],
  );
  // A segunda sobe depois, contra o que a primeira deixou no servidor.
  assert.equal(fila[1].escrita.base.milesimos, 12_000);
});

test("a ordem dos itens na fila é a ordem em que foram contados", () => {
  let fila: EscritaPendente[] = [];
  fila = enfileirar(fila, pendente("a", "k1", 1000));
  fila = enfileirar(fila, pendente("b", "k2", 2000));
  fila = enfileirar(fila, pendente("a", "k3", 3000));

  assert.deepEqual(
    fila.map((p) => p.escrita.insumoId),
    ["a", "b"],
  );
  assert.equal(fila[0].escrita.chave, "k3");
});

test("a espera entre as tentativas cresce, e para em 30 segundos", () => {
  assert.equal(esperaDaTentativa(1), 2000);
  assert.equal(esperaDaTentativa(2), 4000);
  assert.equal(esperaDaTentativa(3), 8000);
  assert.equal(esperaDaTentativa(10), 30_000);
});
