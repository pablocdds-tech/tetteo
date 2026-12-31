import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  lerUsuarios,
  podeAcessar,
  podeMudar,
  transicoes,
  validarBloqueio,
} from "./painel";

const HASH = `scrypt$${"a".repeat(32)}$${"b".repeat(128)}`;

describe("usuários do painel", () => {
  it("lê os válidos e descarta os malformados", () => {
    const json = JSON.stringify([
      {
        usuario: "gerente",
        hash: HASH,
        papeis: ["reservas", "candidaturas", "inventado"],
      },
      { usuario: "X", hash: HASH, papeis: ["reservas"] },
      { usuario: "semhash", hash: "123", papeis: ["reservas"] },
      { usuario: "sempapel", hash: HASH, papeis: [] },
      { usuario: "sopapelfalso", hash: HASH, papeis: ["admin"] },
      null,
    ]);
    assert.deepEqual(lerUsuarios(json), [
      { usuario: "gerente", hash: HASH, papeis: ["reservas", "candidaturas"] },
    ]);
  });
  it("variável ausente, vazia ou quebrada não libera ninguém", () => {
    assert.deepEqual(lerUsuarios(undefined), []);
    assert.deepEqual(lerUsuarios(""), []);
    assert.deepEqual(lerUsuarios("{quebrado"), []);
    assert.deepEqual(lerUsuarios('{"usuario":"a"}'), []);
  });
  it("papel decide o acesso; sem sessão, nada", () => {
    assert.equal(podeAcessar({ papeis: ["reservas"] }, "reservas"), true);
    assert.equal(podeAcessar({ papeis: ["reservas"] }, "candidaturas"), false);
    assert.equal(podeAcessar(null, "reservas"), false);
  });
});

describe("situação da reserva", () => {
  it("caminhos permitidos", () => {
    assert.deepEqual(transicoes("solicitada"), ["confirmada", "cancelada"]);
    assert.equal(podeMudar("confirmada", "compareceu"), true);
    assert.equal(podeMudar("confirmada", "nao_compareceu"), true);
    assert.equal(podeMudar("compareceu", "nao_compareceu"), true);
    assert.equal(podeMudar("nao_compareceu", "compareceu"), true);
  });
  it("cancelada não volta; não se marca presença sem confirmar; nada vai para si mesmo", () => {
    assert.deepEqual(transicoes("cancelada"), []);
    assert.equal(podeMudar("solicitada", "compareceu"), false);
    assert.equal(podeMudar("compareceu", "cancelada"), false);
    assert.equal(podeMudar("confirmada", "confirmada"), false);
    assert.equal(podeMudar("confirmada", "solicitada"), false);
  });
});

describe("bloqueio de horário", () => {
  const b = (extra: object = {}) => ({
    lojaId: "a",
    data: "2026-12-30",
    ...extra,
  });
  it("dia inteiro ou faixa de horário", () => {
    assert.equal(validarBloqueio(b(), ["a"]), null);
    assert.equal(
      validarBloqueio(b({ inicio: "19:00", fim: "21:00", motivo: "evento" }), [
        "a",
      ]),
      null,
    );
    assert.equal(
      validarBloqueio(b({ inicio: "22:00", fim: "01:00" }), ["a"]),
      null,
    ); // passa da meia-noite
  });
  it("recusa o incompleto e o inválido", () => {
    assert.match(validarBloqueio(b({ lojaId: "z" }), ["a"])!, /unidade/);
    assert.match(validarBloqueio(b({ data: "30/12" }), ["a"])!, /data/);
    assert.match(
      validarBloqueio(b({ inicio: "19:00" }), ["a"])!,
      /início e o fim/,
    );
    assert.match(
      validarBloqueio(b({ inicio: "25:00", fim: "26:00" }), ["a"])!,
      /inválido/,
    );
    assert.match(
      validarBloqueio(b({ inicio: "19:00", fim: "19:00" }), ["a"])!,
      /iguais/,
    );
    assert.match(
      validarBloqueio(b({ motivo: "x".repeat(121) }), ["a"])!,
      /longo/,
    );
  });
});
