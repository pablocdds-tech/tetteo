import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fotoParaOModelo, turnoDoDono } from "./foto";

/** Os primeiros bytes de cada formato aceito. Não são imagens de verdade. */
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
const WEBP = new Uint8Array([
  ...Buffer.from("RIFF"),
  0,
  0,
  0,
  0,
  ...Buffer.from("WEBP"),
]);

describe("a foto que vai ao modelo", () => {
  it("leva o tipo dos próprios bytes e o conteúdo em base64", () => {
    assert.deepEqual(fotoParaOModelo(JPG, "image/jpeg"), {
      tipo: "imagem",
      mime: "image/jpeg",
      base64: Buffer.from(JPG).toString("base64"),
    });
    assert.equal(fotoParaOModelo(PNG, "image/png")?.mime, "image/png");
    assert.equal(fotoParaOModelo(WEBP, "image/webp")?.mime, "image/webp");
  });

  it("o que não é a imagem que diz ser não segue", () => {
    assert.equal(fotoParaOModelo(JPG, "image/png"), null);
    assert.equal(fotoParaOModelo(Buffer.from("%PDF-1.7"), "image/jpeg"), null);
    assert.equal(
      fotoParaOModelo(Buffer.from("%PDF-1.7"), "application/pdf"),
      null,
    );
    assert.equal(fotoParaOModelo(new Uint8Array(), "image/jpeg"), null);
  });
});

describe("o turno do dono", () => {
  const foto = fotoParaOModelo(JPG, "image/jpeg")!;

  it("sem foto, o que vai ao modelo é o que fica guardado", () => {
    const turno = turnoDoDono("Quanto vendi ontem?", []);
    assert.deepEqual(turno.aoModelo, {
      tipo: "usuario",
      partes: [{ tipo: "texto", texto: "Quanto vendi ontem?" }],
    });
    assert.deepEqual(turno.guardado, turno.aoModelo);
  });

  it("com foto, a imagem vai depois do texto e não fica guardada", () => {
    const turno = turnoDoDono("[foto] confere essa nota", [foto, foto]);
    assert.deepEqual(turno.aoModelo, {
      tipo: "usuario",
      partes: [
        { tipo: "texto", texto: "[foto] confere essa nota" },
        foto,
        foto,
      ],
    });
    assert.deepEqual(turno.guardado, {
      tipo: "usuario",
      partes: [{ tipo: "texto", texto: "[foto] confere essa nota" }],
    });
    assert.equal(JSON.stringify(turno.guardado).includes(foto.base64), false);
  });
});
