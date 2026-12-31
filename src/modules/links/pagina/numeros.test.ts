import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classificarOrigem,
  codigoDoParceiro,
  codigoReservado,
  lerPeriodo,
  resumir,
} from "./numeros";

describe("origem da visita", () => {
  it("agrupa o que conhece e não guarda texto inventado", () => {
    for (const [v, o] of [
      ["ig", "instagram"],
      ["l.instagram.com", "instagram"],
      ["google.com.br", "google"],
      ["", "direto"],
      [undefined, "direto"],
      ["qualquer-coisa-123", "outros"],
      ["instagram.com.golpe.example", "outros"],
    ] as const)
      assert.equal(classificarOrigem(v, []), o, String(v));
  });
  it("parceiro cadastrado tem linha própria", () => {
    assert.equal(classificarOrigem("Maria", ["maria"]), "p:maria");
    assert.equal(classificarOrigem("maria", []), "outros");
  });
  it("código de parceiro não toma o nome de uma origem", () => {
    assert.equal(codigoDoParceiro("  @Mária Fictícia! "), "maria-ficticia");
    assert.equal(codigoReservado("instagram"), true);
    assert.equal(codigoReservado(""), true);
    assert.equal(codigoReservado("maria"), false);
  });
});

describe("resumo", () => {
  const s = (evento: string, origem: string, total: number, item = "") => ({
    evento,
    origem,
    item,
    total,
  });
  it("soma por origem e por item", () => {
    const r = resumir([
      s("page_view", "instagram", 40),
      s("page_view", "p:maria", 10),
      s("order_click", "instagram", 6),
      s("highlight_click", "instagram", 4, "d-combo"),
      s("highlight_click", "p:maria", 5, "d-combo"),
    ]);
    assert.deepEqual([r.visitas, r.pedir, r.aCadaCem], [50, 15, 30]);
    assert.deepEqual(
      r.origens.map((o) => [o.origem, o.visitas, o.aCadaCem]),
      [
        ["instagram", 40, 25],
        ["p:maria", 10, 50],
      ],
    );
    assert.deepEqual([r.itens.length, r.itens[0].total], [1, 9]);
  });
  it("sem visitas, não inventa proporção", () => {
    assert.equal(resumir([]).aCadaCem, null);
  });
});

describe("período", () => {
  it("compara com o período anterior do mesmo tamanho", () => {
    assert.deepEqual(lerPeriodo({}, "2027-01-10"), {
      de: "2027-01-04",
      ate: "2027-01-10",
      dias: "7",
      antes: { de: "2026-12-28", ate: "2027-01-03" },
    });
  });
  it("aceita datas próprias, limita a um ano e ignora data impossível", () => {
    const p = lerPeriodo({ de: "2027-01-01", ate: "2027-01-03" }, "2027-01-10");
    assert.deepEqual([p.antes.de, p.antes.ate], ["2026-12-29", "2026-12-31"]);
    assert.equal(
      lerPeriodo({ de: "2000-01-01", ate: "2027-01-01" }, "2027-01-10").de,
      "2026-01-01",
    );
    for (const de of ["2027-02-31", "2027-13-01", "ontem"])
      assert.equal(
        lerPeriodo({ de, ate: "2027-03-05" }, "2027-03-10").dias,
        "7",
      );
  });
});
