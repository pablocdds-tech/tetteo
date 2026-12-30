import assert from "node:assert/strict";
import test from "node:test";
import { precoMinimo } from "./preco-minimo";

const grupo = (
  minimo: number,
  calculo: "SOMA" | "MEDIA",
  precos: number[],
) => ({
  id: `g${minimo}${calculo}`,
  nome: "Grupo",
  minimo,
  maximo: 2,
  calculo,
  opcoes: precos.map((precoCentavos, i) => ({
    id: `o${i}`,
    nome: `Opção ${i}`,
    precoCentavos,
  })),
});

test("pizza sem preço base parte do sabor mais barato, sem contar a borda opcional", () => {
  assert.equal(
    precoMinimo({
      precoCentavos: 0,
      grupos: [grupo(1, "MEDIA", [6600, 4800]), grupo(0, "SOMA", [1200])],
    }),
    4800,
  );
});
test("escolhas obrigatórias somam ao preço base", () => {
  assert.equal(
    precoMinimo({
      precoCentavos: 3800,
      grupos: [grupo(1, "SOMA", [200, 0]), grupo(2, "MEDIA", [300, 100, 900])],
    }),
    4000,
  );
});
