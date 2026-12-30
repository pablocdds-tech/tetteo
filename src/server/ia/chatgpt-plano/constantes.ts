/**
 * OS ENDEREÇOS E NOMES FIXOS do login oficial da OpenAI ("Sign in with
 * ChatGPT", uso do plano). Vêm da documentação:
 * https://developers.openai.com/siwc/token-sharing-open-source
 *
 * Onde este arquivo e a documentação divergirem, vale a documentação.
 */

export const EMISSOR = "https://auth.openai.com";
export const URL_AUTORIZACAO = `${EMISSOR}/api/accounts/authorize`;
export const URL_TOKEN = `${EMISSOR}/api/accounts/oauth/token`;
export const URL_DESCOBERTA = `${EMISSOR}/.well-known/openid-configuration`;

/** O recurso para o qual o token vale — e a base da API de inferência. */
export const RECURSO = "https://api.openai.com/v1";

/** A porta de entrada do PRIMEIRO registro. Nunca é o client_id guardado. */
export const CLIENTE_DE_REGISTRO = "dynamic_agent_client";

/** O nome que aparece para o dono na tela de consentimento da OpenAI. */
export const NOME_DO_APP = "Tetteo";

export const ESCOPO_DO_PLANO = "chatgpt.tokens.use.direct";

export const ESCOPOS = [
  "openid",
  "profile",
  "email",
  "offline_access",
  "resource.invoke",
  ESCOPO_DO_PLANO,
] as const;

/** Só a porta pode variar entre logins; esquema, host e caminho, não. */
export const CAMINHO_DE_RETORNO = "/auth/callback";
