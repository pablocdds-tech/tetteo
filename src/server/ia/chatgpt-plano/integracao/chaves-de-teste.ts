import { createSign, generateKeyPairSync, type JsonWebKey } from "node:crypto";

import { EMISSOR } from "../constantes";
import type { Jwks } from "../id-token";

/**
 * CHAVES E ID TOKENS DE TESTE.
 *
 * Um par RSA gerado na hora, descartável: serve para assinar ID tokens de
 * mentira e provar que a validação aceita o certo e recusa o errado. Nenhum
 * teste fala com a OpenAI.
 */

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

export const KID = "chave-de-teste";

export const jwksDeTeste: Jwks = {
  keys: [
    {
      ...(publicKey.export({ format: "jwk" }) as JsonWebKey),
      kid: KID,
      alg: "RS256",
    },
  ],
};

const b64 = (dados: unknown) =>
  Buffer.from(JSON.stringify(dados)).toString("base64url");

export function assinarIdToken(
  reivindicacoes: Record<string, unknown> = {},
  cabecalho: Record<string, unknown> = {},
): string {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = {
    iss: EMISSOR,
    aud: "oaiapp_teste",
    sub: "sujeito-de-teste",
    email: "dono@exemplo.test",
    iat: agora,
    exp: agora + 3600,
    ...reivindicacoes,
  };
  const dados = `${b64({ alg: "RS256", typ: "JWT", kid: KID, ...cabecalho })}.${b64(corpo)}`;
  const assinatura = createSign("RSA-SHA256")
    .update(dados)
    .sign(privateKey)
    .toString("base64url");
  return `${dados}.${assinatura}`;
}
