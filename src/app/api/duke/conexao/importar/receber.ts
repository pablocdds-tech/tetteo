import { importarCredencial } from "@/modules/duke/services/importacao";
import {
  buscarDescoberta,
  buscarJwks,
  type Jwks,
} from "@/server/ia/chatgpt-plano/id-token";
import {
  ARQUIVO_DO_SEGREDO,
  segredoConfere,
} from "@/server/ia/chatgpt-plano/segredo-de-importacao";

/**
 * A PORTA DA IMPORTAÇÃO — as travas, na ordem:
 *
 *   401  sem o segredo de importação desta subida (só existe no contêiner)
 *   413  corpo maior que 64 KB
 *   400  não é JSON
 *   ...  as recusas das regras (formato, escopo, identidade, dono)
 *   200  credencial gravada
 *
 * Fica fora do login (`proxy.ts`): quem chama é um `docker exec` dentro do
 * contêiner, não uma pessoa com sessão. A resposta nunca carrega token.
 */

export const LIMITE_DO_CORPO = 65_536;

const responder = (status: number, corpo: Record<string, unknown>) =>
  Response.json(corpo, { status });

async function chavesDaOpenAi(): Promise<Jwks> {
  const descoberta = await buscarDescoberta();
  return buscarJwks(descoberta.jwksUri);
}

export async function receberImportacao(
  request: Request,
  deps: { jwks?: () => Promise<Jwks>; arquivoDoSegredo?: string } = {},
): Promise<Response> {
  const confere = await segredoConfere(
    request.headers.get("x-duke-importacao"),
    deps.arquivoDoSegredo ?? ARQUIVO_DO_SEGREDO,
  );
  if (!confere) return responder(401, { ok: false, erro: "não autorizado" });

  const texto = await request.text();
  if (Buffer.byteLength(texto, "utf8") > LIMITE_DO_CORPO) {
    return responder(413, { ok: false, erro: "grande demais" });
  }

  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return responder(400, { ok: false, erro: "formato inválido" });
  }

  const resultado = await importarCredencial(corpo, {
    jwks: deps.jwks ?? chavesDaOpenAi,
  });
  if (!resultado.ok) {
    console.warn(`[duke] importação recusada (${resultado.status})`);
    return responder(resultado.status, { ok: false, erro: resultado.erro });
  }

  console.info("[duke] credencial importada");
  return responder(200, { ok: true, criada: resultado.criada });
}
