import { db } from "@/server/db";

import { decifrar } from "./cofre";
import { buscarDescoberta } from "./id-token";
import { revogarSessao } from "./tokens";

/**
 * DESCONECTAR — encerra a sessão na OpenAI e apaga os tokens do cofre.
 *
 * A linha da conexão fica: o dono, a organização, o `client_id` e o modelo
 * continuam lá, para que entrar de novo não mude de quem é o Duke. O que some
 * são os três tokens.
 *
 * Os tokens são apagados MESMO quando a OpenAI não confirma a revogação. Quem
 * pediu para desconectar quer o Tetteo sem a credencial; a sessão que talvez
 * tenha sobrado do lado de lá é avisada na tela, com o caminho para encerrá-la
 * nas configurações do ChatGPT.
 *
 * Usa a mesma trava da renovação: as duas nunca correm juntas, então uma
 * renovação não grava um token novo por cima de uma conexão desconectada.
 */

export type Desconexao =
  | { tipo: "desconectada"; revogada: boolean }
  | { tipo: "ja-desconectada" }
  | { tipo: "sem-conexao" };

export type DependenciasDaDesconexao = {
  /** `true` só quando a OpenAI confirmou a revogação. */
  revogar?: (d: { clientId: string; refreshToken: string }) => Promise<boolean>;
};

/** O endereço de revogação vem da descoberta da OpenAI, nunca do código. */
async function revogarNaOpenAi(d: {
  clientId: string;
  refreshToken: string;
}): Promise<boolean> {
  try {
    const { enderecoDeRevogacao } = await buscarDescoberta();
    if (!enderecoDeRevogacao) return false;
    return await revogarSessao({ ...d, endereco: enderecoDeRevogacao });
  } catch {
    return false;
  }
}

export async function desconectarConexao(
  conexaoId: string,
  deps: DependenciasDaDesconexao = {},
): Promise<Desconexao> {
  const revogar = deps.revogar ?? revogarNaOpenAi;

  return db.$transaction(
    async (tx): Promise<Desconexao> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:renovacao:${conexaoId}`}, 0))`;

      const linha = await tx.dukeConexaoChatgpt.findUnique({
        where: { id: conexaoId },
      });
      if (!linha) return { tipo: "sem-conexao" };
      if (linha.situacao === "DESCONECTADA") return { tipo: "ja-desconectada" };

      // Token que não decifra (a chave do cofre mudou) não tem como ser
      // revogado daqui: segue para apagar, com a revogação não confirmada.
      let refreshToken: string | null = null;
      try {
        refreshToken = decifrar(
          {
            organizacaoId: linha.organizacaoId,
            usuarioId: linha.usuarioId,
            conexaoId: linha.id,
          },
          linha.refreshTokenCifrado,
        );
      } catch {
        refreshToken = null;
      }
      const revogada = refreshToken
        ? await revogar({ clientId: linha.clientId, refreshToken })
        : false;

      await tx.dukeConexaoChatgpt.update({
        where: { id: linha.id },
        data: {
          accessTokenCifrado: "",
          refreshTokenCifrado: "",
          idTokenCifrado: null,
          renovarAPartirDe: null,
          situacao: "DESCONECTADA",
          ultimoErro: revogada ? null : "revogacao_nao_confirmada",
        },
      });
      await tx.auditoria.create({
        data: {
          organizacaoId: linha.organizacaoId,
          usuarioId: linha.usuarioId,
          entidade: "DukeConexaoChatgpt",
          entidadeId: linha.id,
          acao: "ALTEROU",
          // Só a situação. Token nunca entra na auditoria.
          valoresAntes: { situacao: linha.situacao },
          valoresDepois: { situacao: "DESCONECTADA", revogada },
        },
      });
      return { tipo: "desconectada", revogada };
    },
    // A descoberta tem teto de 10 s e a revogação, de 15 s.
    { timeout: 30_000, maxWait: 30_000 },
  );
}
