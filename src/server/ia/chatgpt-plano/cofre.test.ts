import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  CofreIndisponivel,
  CredencialIlegivel,
  cifrar,
  decifrar,
} from "./cofre";

const env = { AUTH_SECRET: "segredo-de-teste-com-mais-de-trinta-e-dois" };
const escopo = { organizacaoId: "org-1", usuarioId: "u-1", conexaoId: "c-1" };

describe("o cofre", () => {
  it("devolve o que guardou, e o cifrado não mostra o texto", () => {
    const cifrado = cifrar(escopo, "token-secreto-123", env);
    assert.ok(!cifrado.includes("token-secreto-123"));
    assert.equal(decifrar(escopo, cifrado, env), "token-secreto-123");
  });

  it("cifrar duas vezes o mesmo texto dá resultados diferentes", () => {
    assert.notEqual(cifrar(escopo, "x", env), cifrar(escopo, "x", env));
  });

  it("não decifra com outra organização, outro usuário ou outra conexão", () => {
    const cifrado = cifrar(escopo, "token", env);
    for (const outro of [
      { ...escopo, organizacaoId: "org-2" },
      { ...escopo, usuarioId: "u-2" },
      { ...escopo, conexaoId: "c-2" },
    ]) {
      assert.throws(() => decifrar(outro, cifrado, env), CredencialIlegivel);
    }
  });

  it("não decifra texto adulterado nem com outra chave", () => {
    const cifrado = cifrar(escopo, "token", env);
    const adulterado =
      cifrado.slice(0, -2) + (cifrado.endsWith("A") ? "B" : "A");
    assert.throws(() => decifrar(escopo, adulterado, env), CredencialIlegivel);
    assert.throws(
      () =>
        decifrar(escopo, cifrado, {
          AUTH_SECRET: "outro-segredo-tambem-com-mais-de-trinta-e-dois",
        }),
      CredencialIlegivel,
    );
  });

  it("DUKE_CREDENTIAL_KEY tem precedência sobre AUTH_SECRET", () => {
    const comChave = {
      ...env,
      DUKE_CREDENTIAL_KEY: "chave-propria-do-duke-com-trinta-e-dois-ou-mais",
    };
    const cifrado = cifrar(escopo, "token", comChave);
    assert.throws(() => decifrar(escopo, cifrado, env), CredencialIlegivel);
    assert.equal(decifrar(escopo, cifrado, comChave), "token");
  });

  it("sem segredo, ou com segredo curto, o cofre fica indisponível", () => {
    assert.throws(() => cifrar(escopo, "x", {}), CofreIndisponivel);
    assert.throws(
      () => cifrar(escopo, "x", { AUTH_SECRET: "curto" }),
      CofreIndisponivel,
    );
    assert.throws(() => decifrar(escopo, "abc", {}), CofreIndisponivel);
  });
});
