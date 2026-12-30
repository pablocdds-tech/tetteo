import { RECURSO, URL_TOKEN } from "./constantes";

/**
 * O SERVIDOR DE TOKENS DA OPENAI — troca do código, renovação e revogação.
 *
 * O `fetch` entra por parâmetro: os testes passam um de mentira, e nenhum
 * teste fala com a OpenAI. Cliente público: não existe client secret.
 *
 * A regra deste arquivo: nenhuma mensagem de erro carrega token. O que sobe é
 * um código curto, e se ele é definitivo ou não.
 */

export type RespostaDeTokens = {
  accessToken: string;
  refreshToken: string;
  /** Vem na troca do código; na renovação pode faltar. */
  idToken: string | null;
  expiraEmSegundos: number;
  escopos: string[];
  /** `earliest_refresh_at`: antes disso, não adianta renovar. */
  renovarAPartirDe: Date | null;
};

/**
 * Definitivo = o token de renovação não serve mais: é preciso entrar de novo.
 * O resto (rede, 5xx, resposta truncada) é passageiro: a credencial fica.
 */
const DEFINITIVOS = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
  "invalid_client",
]);

export class ErroDeTokens extends Error {
  constructor(
    readonly codigo: string,
    readonly definitivo: boolean,
  ) {
    super(`servidor de tokens: ${codigo}`);
    this.name = "ErroDeTokens";
  }
}

type Buscar = typeof fetch;

const LIMITE_MS = 15_000;
const FORMULARIO = { "content-type": "application/x-www-form-urlencoded" };

function instante(valor: unknown): Date | null {
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) {
    // Segundos ou milissegundos desde 1970: os dois aparecem em APIs OAuth.
    return new Date(valor > 1e12 ? valor : valor * 1000);
  }
  if (typeof valor === "string" && valor) {
    const data = new Date(valor);
    return Number.isFinite(data.getTime()) ? data : null;
  }
  return null;
}

async function pedir(
  campos: Record<string, string>,
  buscar: Buscar,
): Promise<RespostaDeTokens> {
  let resposta: Response;
  try {
    resposta = await buscar(URL_TOKEN, {
      method: "POST",
      headers: FORMULARIO,
      body: new URLSearchParams(campos).toString(),
      signal: AbortSignal.timeout(LIMITE_MS),
      redirect: "error",
    });
  } catch {
    throw new ErroDeTokens("indisponivel", false);
  }

  const corpo = (await resposta.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;

  if (!resposta.ok) {
    const codigo =
      typeof corpo?.error === "string"
        ? corpo.error.slice(0, 80)
        : `http_${resposta.status}`;
    throw new ErroDeTokens(codigo, DEFINITIVOS.has(codigo));
  }

  const acesso = corpo?.access_token;
  const renovacao = corpo?.refresh_token;
  const validade = corpo?.expires_in;
  if (
    typeof acesso !== "string" ||
    typeof renovacao !== "string" ||
    typeof validade !== "number"
  ) {
    throw new ErroDeTokens("resposta_incompleta", false);
  }

  return {
    accessToken: acesso,
    refreshToken: renovacao,
    idToken: typeof corpo?.id_token === "string" ? corpo.id_token : null,
    expiraEmSegundos: validade,
    escopos:
      typeof corpo?.scope === "string"
        ? corpo.scope.split(" ").filter(Boolean)
        : [],
    renovarAPartirDe: instante(corpo?.earliest_refresh_at),
  };
}

export function trocarCodigo(
  d: {
    clientId: string;
    code: string;
    verificador: string;
    redirectUri: string;
  },
  buscar: Buscar = fetch,
): Promise<RespostaDeTokens> {
  return pedir(
    {
      grant_type: "authorization_code",
      client_id: d.clientId,
      code: d.code,
      code_verifier: d.verificador,
      redirect_uri: d.redirectUri,
      resource: RECURSO,
    },
    buscar,
  );
}

/** Sem `scope`: omitir é o que mantém a concessão original. */
export function renovarTokens(
  d: { clientId: string; refreshToken: string },
  buscar: Buscar = fetch,
): Promise<RespostaDeTokens> {
  return pedir(
    {
      grant_type: "refresh_token",
      client_id: d.clientId,
      refresh_token: d.refreshToken,
      resource: RECURSO,
    },
    buscar,
  );
}

/**
 * Encerra a sessão renovável. `true` só com HTTP 200 — inclusive para token
 * que já não valia. Qualquer outra coisa é "revogação não confirmada".
 */
export async function revogarSessao(
  d: { clientId: string; refreshToken: string; endereco: string },
  buscar: Buscar = fetch,
): Promise<boolean> {
  try {
    const resposta = await buscar(d.endereco, {
      method: "POST",
      headers: FORMULARIO,
      body: new URLSearchParams({
        token: d.refreshToken,
        token_type_hint: "refresh_token",
        client_id: d.clientId,
      }).toString(),
      signal: AbortSignal.timeout(LIMITE_MS),
      redirect: "error",
    });
    return resposta.status === 200;
  } catch {
    return false;
  }
}
