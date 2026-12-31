import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { comOutrosCanais } from "./ocupacao";
import type { Loja, Mesa } from "./types";

const loja = (mesas: Mesa[]): Loja => ({
  id: "loja",
  nome: "Loja fictícia",
  servicos: [],
  fusoHorario: "America/Fortaleza",
  horarios: [],
  canais: {},
  reservas: {
    ativa: true,
    mesas,
    duracaoMin: 90,
    intervaloMin: 0,
    passoMin: 30,
    antecedenciaMinMin: 60,
    antecedenciaMaxDias: 30,
    grupoMaximo: 8,
    toleranciaMin: 15,
  },
});
const mesasDe = (mesas: Mesa[], outras: { hora: string; pessoas: number }[]) =>
  comOutrosCanais(loja(mesas), [], outras, "2027-03-05").map((r) => r.mesas);
const separadas: Mesa[] = [
  { id: "A", lugares: 4 },
  { id: "B", lugares: 4 },
  { id: "C", lugares: 2 },
];

describe("reservas feitas em outro canal", () => {
  it("ocupam a menor mesa em que o grupo cabe", () => {
    assert.deepEqual(mesasDe(separadas, [{ hora: "19:00", pessoas: 2 }]), [
      ["C"],
    ]);
  });
  it("grupo que não cabe em nenhuma junção prevista ocupa mesas mesmo assim", () => {
    assert.deepEqual(mesasDe(separadas, [{ hora: "19:00", pessoas: 8 }]), [
      ["A", "B"],
    ]);
  });
  it("grupo maior que o salão ocupa tudo", () => {
    assert.deepEqual(mesasDe(separadas, [{ hora: "19:00", pessoas: 50 }]), [
      ["A", "B", "C"],
    ]);
  });
  it("horários que se sobrepõem não dividem mesa", () => {
    const r = mesasDe(separadas, [
      { hora: "19:30", pessoas: 4 },
      { hora: "19:00", pessoas: 4 },
      { hora: "20:30", pessoas: 4 },
    ]);
    assert.deepEqual(r, [["A"], ["B"], ["A"]]);
  });
});
