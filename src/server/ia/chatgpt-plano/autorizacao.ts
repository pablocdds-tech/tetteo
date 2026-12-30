import { createHash, randomBytes, randomUUID } from "node:crypto";

import {
  CAMINHO_DE_RETORNO,
  CLIENTE_DE_REGISTRO,
  ESCOPOS,
  NOME_DO_APP,
  RECURSO,
  URL_AUTORIZACAO,
} from "./constantes";

/**
 * AS REGRAS DO LOGIN — funções puras.
 *
 * Nada aqui abre navegador, escuta porta ou fala com a rede: isso é do script
 * do computador do dono. Aqui mora o que precisa estar CERTO e, por isso,
 * testado: o que vai no endereço, e o que se aceita de volta.
 */

/** Os valores de UMA tentativa. Novos a cada vez; guardados até o retorno. */
export type Tentativa = {
  state: string;
  nonce: string;
  verificador: string;
  redirectUri: string;
  /** `dynamic_agent_client` no primeiro registro; depois, o emitido. */
  clientId: string;
};

const aleatorio = (bytes: number) => randomBytes(bytes).toString("base64url");

/** Um identificador de máquina novo. Opaco: não é credencial nem identidade. */
export function novoHostId(): string {
  return `urn:uuid:${randomUUID()}`;
}

export function novaTentativa(
  porta: number,
  clientIdEmitido: string | null,
): Tentativa {
  if (!Number.isInteger(porta) || porta < 1024 || porta > 65535) {
    throw new Error("porta de retorno inválida");
  }
  return {
    state: aleatorio(32),
    nonce: aleatorio(32),
    // 48 bytes viram 64 caracteres: dentro dos 43 a 128 que o PKCE exige.
    verificador: aleatorio(48),
    // 127.0.0.1, nunca "localhost": a OpenAI compara o texto.
    redirectUri: `http://127.0.0.1:${porta}${CAMINHO_DE_RETORNO}`,
    clientId: clientIdEmitido ?? CLIENTE_DE_REGISTRO,
  };
}

export function desafioPkce(verificador: string): string {
  return createHash("sha256").update(verificador).digest("base64url");
}

export function enderecoDeAutorizacao(
  t: Tentativa,
  o: { hostId: string; idTokenHint?: string; loginHint?: string },
): string {
  const url = new URL(URL_AUTORIZACAO);
  const p = url.searchParams;
  p.set("response_type", "code");
  p.set("client_id", t.clientId);
  if (t.clientId === CLIENTE_DE_REGISTRO) {
    // Só no primeiro registro. Na reautorização a OpenAI pede para omitir.
    p.set("agent_name_hint", NOME_DO_APP);
  } else {
    if (o.idTokenHint) p.set("id_token_hint", o.idTokenHint);
    if (o.loginHint) p.set("login_hint", o.loginHint);
  }
  p.set("ext_agent_host_id", o.hostId);
  p.set("redirect_uri", t.redirectUri);
  p.set("scope", ESCOPOS.join(" "));
  p.set("resource", RECURSO);
  p.set("state", t.state);
  p.set("nonce", t.nonce);
  p.set("code_challenge", desafioPkce(t.verificador));
  p.set("code_challenge_method", "S256");
  return url.toString();
}

export type Retorno =
  | { tipo: "ok"; code: string; clientId: string }
  | { tipo: "negado" }
  | { tipo: "erro"; motivo: string };

/**
 * O que se aceita de volta. A ordem importa: o `state` vem primeiro, porque
 * sem ele nada do que chegou é desta tentativa — nem o "negado".
 */
export function conferirRetorno(
  t: Tentativa,
  parametros: URLSearchParams,
): Retorno {
  if (parametros.get("state") !== t.state) {
    return { tipo: "erro", motivo: "o state do retorno não confere" };
  }
  const erro = parametros.get("error");
  if (erro === "access_denied") return { tipo: "negado" };
  if (erro) {
    return { tipo: "erro", motivo: `a OpenAI devolveu ${erro.slice(0, 80)}` };
  }
  const code = parametros.get("code");
  if (!code) return { tipo: "erro", motivo: "o retorno veio sem código" };

  const devolvido = parametros.get("client_id");
  if (t.clientId === CLIENTE_DE_REGISTRO) {
    if (!devolvido || devolvido === CLIENTE_DE_REGISTRO) {
      return {
        tipo: "erro",
        motivo:
          "registro incompleto: a OpenAI não devolveu o client_id emitido",
      };
    }
    return { tipo: "ok", code, clientId: devolvido };
  }
  if (devolvido && devolvido !== t.clientId) {
    return { tipo: "erro", motivo: "o retorno trouxe outro client_id" };
  }
  return { tipo: "ok", code, clientId: t.clientId };
}
