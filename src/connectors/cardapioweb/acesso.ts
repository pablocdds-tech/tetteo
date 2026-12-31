import type { CardapioWebRecebimento } from "@prisma/client";
import { ClienteCw } from "./client";
import { configApiCw, ErroCw, type AmbienteCw } from "./config";
import { controleDeCotaCw } from "./configuracao";
import { contextoLegadoCw } from "./recebimento";
import { decifrarCw } from "./seguranca";
import { tokenDaConexaoCw } from "./servico";

export type AcessoCw = {
  client: ClienteCw;
  token: string;
  oauth: boolean;
  escopos: ReadonlySet<string>;
};

/**
 * Credencial do recebimento, no modelo com que ele foi conectado. Não existe
 * troca automática entre OAuth e chave legada: cada conexão usa só o seu.
 */
export async function acessoDoRecebimentoCw(
  row: Pick<
    CardapioWebRecebimento,
    | "autenticacao"
    | "conexaoId"
    | "apiKeyCifrada"
    | "ambiente"
    | "merchantId"
    | "organizacaoId"
    | "unidadeId"
  >,
): Promise<AcessoCw> {
  if (row.autenticacao === "OAUTH") {
    if (!row.conexaoId)
      throw new ErroCw("reconectar", "Conecte a loja Cardápio Web novamente.");
    const { config, token, escopos } = await tokenDaConexaoCw(row.conexaoId);
    return {
      // A cota OAuth é dividida entre todas as lojas do mesmo aplicativo.
      client: new ClienteCw(
        config,
        fetch,
        "bearer",
        controleDeCotaCw(`app:${config.ambiente}:${config.clientId}`),
      ),
      token,
      oauth: true,
      escopos,
    };
  }
  if (!row.apiKeyCifrada)
    throw new ErroCw("reconectar", "Conecte a loja Cardápio Web novamente.");
  return {
    client: new ClienteCw(
      configApiCw(row.ambiente as AmbienteCw),
      fetch,
      "api-key",
      controleDeCotaCw(`loja:${row.ambiente}:${row.merchantId}`),
    ),
    token: decifrarCw(
      row.apiKeyCifrada,
      contextoLegadoCw(row, row.ambiente, row.merchantId),
    ),
    oauth: false,
    escopos: new Set(),
  };
}
