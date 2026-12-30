import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

import { EMISSOR, URL_DESCOBERTA } from "./constantes";

/**
 * A VALIDAÇÃO DO ID TOKEN.
 *
 * Um ID token só vale depois de conferidos, nesta ordem: assinatura contra as
 * chaves publicadas pela OpenAI, emissor, audiência (o client_id EMITIDO),
 * validade e, quando há, o nonce da tentativa. Token válido não autoriza uso
 * do plano: isso é o escopo `chatgpt.tokens.use.direct`, conferido à parte.
 *
 * Sem biblioteca: `node:crypto` verifica RS256 e ES256, e quanto menos
 * dependência num código que decide identidade, melhor.
 */

export type ChaveJwk = JsonWebKey & { kid?: string; alg?: string };
export type Jwks = { keys: ChaveJwk[] };
export type Identidade = { sujeito: string; email: string | null };

export class IdTokenInvalido extends Error {
  constructor(readonly motivo: string) {
    super(`ID token inválido: ${motivo}`);
    this.name = "IdTokenInvalido";
  }
}

function ler(parte: string): Record<string, unknown> {
  try {
    const dados: unknown = JSON.parse(
      Buffer.from(parte, "base64url").toString("utf8"),
    );
    if (typeof dados !== "object" || dados === null) throw new Error();
    return dados as Record<string, unknown>;
  } catch {
    throw new IdTokenInvalido("formato");
  }
}

export function validarIdToken(
  idToken: string,
  o: { jwks: Jwks; clientId: string; nonce?: string; agora?: Date },
): Identidade {
  const partes = idToken.split(".");
  if (partes.length !== 3) throw new IdTokenInvalido("formato");
  const [cabecalhoB64, corpoB64, assinaturaB64] = partes;

  const cabecalho = ler(cabecalhoB64);
  const alg = cabecalho.alg;
  // Lista fechada. "none" e HS256 (que aceitaria a chave pública como
  // segredo) não entram.
  if (alg !== "RS256" && alg !== "ES256") {
    throw new IdTokenInvalido("algoritmo não aceito");
  }

  const chave = cabecalho.kid
    ? o.jwks.keys.find((k) => k.kid === cabecalho.kid)
    : o.jwks.keys.length === 1
      ? o.jwks.keys[0]
      : undefined;
  if (!chave) throw new IdTokenInvalido("chave desconhecida");

  let confere = false;
  try {
    const publica = createPublicKey({ key: chave, format: "jwk" });
    confere = verify(
      "sha256",
      Buffer.from(`${cabecalhoB64}.${corpoB64}`),
      alg === "ES256" ? { key: publica, dsaEncoding: "ieee-p1363" } : publica,
      Buffer.from(assinaturaB64, "base64url"),
    );
  } catch {
    confere = false;
  }
  if (!confere) throw new IdTokenInvalido("assinatura");

  const corpo = ler(corpoB64);
  if (corpo.iss !== EMISSOR) throw new IdTokenInvalido("emissor");

  const aud = corpo.aud;
  const audienciaConfere =
    aud === o.clientId || (Array.isArray(aud) && aud.includes(o.clientId));
  if (!audienciaConfere) throw new IdTokenInvalido("audiência");

  const agora = Math.floor((o.agora ?? new Date()).getTime() / 1000);
  if (typeof corpo.exp !== "number" || corpo.exp <= agora) {
    throw new IdTokenInvalido("vencido");
  }
  if (o.nonce !== undefined && corpo.nonce !== o.nonce) {
    throw new IdTokenInvalido("nonce");
  }
  if (typeof corpo.sub !== "string" || !corpo.sub) {
    throw new IdTokenInvalido("sem sujeito");
  }

  return {
    sujeito: corpo.sub,
    email: typeof corpo.email === "string" ? corpo.email : null,
  };
}

type Buscar = typeof fetch;
const LIMITE_MS = 10_000;

/** De onde vêm as chaves e o endereço de revogação. Nunca escritos no código. */
export async function buscarDescoberta(
  buscar: Buscar = fetch,
): Promise<{ jwksUri: string; enderecoDeRevogacao: string | null }> {
  const resposta = await buscar(URL_DESCOBERTA, {
    signal: AbortSignal.timeout(LIMITE_MS),
    redirect: "error",
  });
  if (!resposta.ok) throw new Error("descoberta da OpenAI indisponível");
  const dados = (await resposta.json()) as Record<string, unknown>;
  if (
    dados.issuer !== EMISSOR ||
    typeof dados.jwks_uri !== "string" ||
    !dados.jwks_uri.startsWith("https://")
  ) {
    throw new Error("descoberta da OpenAI em formato inesperado");
  }
  return {
    jwksUri: dados.jwks_uri,
    enderecoDeRevogacao:
      typeof dados.revocation_endpoint === "string" &&
      dados.revocation_endpoint.startsWith("https://")
        ? dados.revocation_endpoint
        : null,
  };
}

export async function buscarJwks(
  jwksUri: string,
  buscar: Buscar = fetch,
): Promise<Jwks> {
  const resposta = await buscar(jwksUri, {
    signal: AbortSignal.timeout(LIMITE_MS),
    redirect: "error",
  });
  if (!resposta.ok) throw new Error("chaves da OpenAI indisponíveis");
  const dados = (await resposta.json()) as { keys?: unknown };
  if (!Array.isArray(dados.keys)) {
    throw new Error("chaves da OpenAI em formato inesperado");
  }
  return { keys: dados.keys as ChaveJwk[] };
}
