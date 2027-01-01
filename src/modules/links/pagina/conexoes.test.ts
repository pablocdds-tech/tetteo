import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anotarSeguidores, crescimento } from "./conexoes";

describe("seguidores por dia", () => {
  it("guarda um ponto por dia e no máximo 90", () => {
    let h: { dia: string; seguidores: number }[] = [];
    for (let i = 0; i < 100; i++)
      h = anotarSeguidores(
        h,
        new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
        i,
      );
    assert.equal(h.length, 90);
    h = anotarSeguidores(h, h.at(-1)!.dia, 500);
    assert.deepEqual([h.length, h.at(-1)!.seguidores], [90, 500]);
  });
  it("compara com até 30 dias atrás, e não inventa com um ponto só", () => {
    const p = (dia: string, seguidores: number) => ({ dia, seguidores });
    assert.equal(crescimento([]), null);
    assert.equal(crescimento([p("2027-01-10", 5)]), null);
    assert.deepEqual(
      crescimento([
        p("2026-11-01", 1),
        p("2027-01-01", 90),
        p("2027-01-10", 80),
      ]),
      { desde: "2027-01-01", diferenca: -10 },
    );
  });
});
