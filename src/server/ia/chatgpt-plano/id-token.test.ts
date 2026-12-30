import assert from "node:assert/strict";
import { generateKeyPairSync, sign, type JsonWebKey } from "node:crypto";
import { describe, it } from "node:test";

import {
  IdTokenInvalido,
  buscarDescoberta,
  buscarJwks,
  validarIdToken,
} from "./id-token";
import { assinarIdToken, jwksDeTeste } from "./integracao/chaves-de-teste";

const opcoes = { jwks: jwksDeTeste, clientId: "oaiapp_teste" };

function recusa(token: string, motivo: string, extra: object = {}) {
  assert.throws(
    () => validarIdToken(token, { ...opcoes, ...extra }),
    (e: unknown) => e instanceof IdTokenInvalido && e.motivo === motivo,
  );
}

describe("a validação do ID token", () => {
  it("aceita o token certo e devolve sujeito e e-mail", () => {
    assert.deepEqual(validarIdToken(assinarIdToken(), opcoes), {
      sujeito: "sujeito-de-teste",
      email: "dono@exemplo.test",
    });
  });

  it("aceita audiência em lista e confere o nonce quando pedido", () => {
    const token = assinarIdToken({
      aud: ["outro", "oaiapp_teste"],
      nonce: "n-1",
    });
    assert.equal(
      validarIdToken(token, { ...opcoes, nonce: "n-1" }).sujeito,
      "sujeito-de-teste",
    );
    recusa(token, "nonce", { nonce: "n-2" });
  });

  it("recusa corpo adulterado", () => {
    const [cabecalho, , assinatura] = assinarIdToken().split(".");
    const corpoFalso = Buffer.from(
      JSON.stringify({
        iss: "https://auth.openai.com",
        aud: "oaiapp_teste",
        sub: "invasor",
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    ).toString("base64url");
    recusa(`${cabecalho}.${corpoFalso}.${assinatura}`, "assinatura");
  });

  it("recusa emissor, audiência e validade errados", () => {
    recusa(assinarIdToken({ iss: "https://outro.test" }), "emissor");
    recusa(assinarIdToken({ aud: "oaiapp_outro" }), "audiência");
    recusa(
      assinarIdToken({ exp: Math.floor(Date.now() / 1000) - 10 }),
      "vencido",
    );
    recusa(assinarIdToken({ sub: "" }), "sem sujeito");
  });

  it("recusa algoritmo 'none', chave desconhecida e formato quebrado", () => {
    recusa(assinarIdToken({}, { alg: "none" }), "algoritmo não aceito");
    recusa(assinarIdToken({}, { kid: "outra-chave" }), "chave desconhecida");
    recusa("não.é.um.token", "formato");
    recusa("abc", "formato");
  });

  it("aceita ES256", () => {
    const par = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const b64 = (d: unknown) =>
      Buffer.from(JSON.stringify(d)).toString("base64url");
    const dados = `${b64({ alg: "ES256", kid: "ec-1" })}.${b64({
      iss: "https://auth.openai.com",
      aud: "oaiapp_teste",
      sub: "sujeito-ec",
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}`;
    const assinatura = sign("sha256", Buffer.from(dados), {
      key: par.privateKey,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    const jwks = {
      keys: [
        {
          ...(par.publicKey.export({ format: "jwk" }) as JsonWebKey),
          kid: "ec-1",
        },
      ],
    };
    assert.deepEqual(
      validarIdToken(`${dados}.${assinatura}`, {
        jwks,
        clientId: "oaiapp_teste",
      }),
      { sujeito: "sujeito-ec", email: null },
    );
  });
});

describe("a descoberta", () => {
  const responder = (corpo: unknown, status = 200) =>
    (async () =>
      new Response(JSON.stringify(corpo), {
        status,
      })) as unknown as typeof fetch;

  it("devolve o endereço das chaves e o de revogação", async () => {
    assert.deepEqual(
      await buscarDescoberta(
        responder({
          issuer: "https://auth.openai.com",
          jwks_uri: "https://auth.openai.com/.well-known/jwks.json",
          revocation_endpoint: "https://auth.openai.com/oauth/revoke",
        }),
      ),
      {
        jwksUri: "https://auth.openai.com/.well-known/jwks.json",
        enderecoDeRevogacao: "https://auth.openai.com/oauth/revoke",
      },
    );
  });

  it("recusa emissor trocado, chaves fora de https e resposta ruim", async () => {
    await assert.rejects(
      buscarDescoberta(
        responder({
          issuer: "https://outro.test",
          jwks_uri: "https://x.test/k",
        }),
      ),
    );
    await assert.rejects(
      buscarDescoberta(
        responder({
          issuer: "https://auth.openai.com",
          jwks_uri: "http://auth.openai.com/k",
        }),
      ),
    );
    await assert.rejects(buscarDescoberta(responder({}, 500)));
  });

  it("as chaves precisam vir numa lista", async () => {
    assert.equal(
      (await buscarJwks("https://x.test/k", responder(jwksDeTeste))).keys
        .length,
      1,
    );
    await assert.rejects(
      buscarJwks("https://x.test/k", responder({ keys: 1 })),
    );
  });
});
