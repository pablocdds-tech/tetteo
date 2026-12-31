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
 *
 * A importação de uma credencial nova usa outra trava. Por isso o apagar é
 * condicional: só apaga se a credencial ainda é a que foi revogada. Se alguém
 * entrou de novo no meio do caminho, a credencial nova fica, e quem chamou
 * fica sabendo (`mudou`).
 */

export type Desconexao =
  | { tipo: "desconectada"; revogada: boolean }
  | { tipo: "ja-desconectada" }
  | { tipo: "sem-conexao" }
  /** Entraram de novo durante a desconexão: nada foi apagado. */
  | { tipo: "mudou" };

type Revogar = (d: {
  clientId: string;
  refreshToken: string;
}) => Promise<boolean>;

export type DependenciasDaDesconexao = {
  /** `true` só quando a OpenAI confirmou a revogação. */
  revogar?: Revogar;
};

/**
 * O endereço de revogação vem da descoberta da OpenAI, nunca do código. É
 * lido ANTES da trava, para a espera dele não contar no tempo da transação.
 */
async function revogadorDaOpenAi(): Promise<Revogar> {
  let endereco: string | null = null;
  try {
    endereco = (await buscarDescoberta()).enderecoDeRevogacao;
  } catch {
    endereco = null;
  }
  return async (d) => (endereco ? revogarSessao({ ...d, endereco }) : false);
}

export async function desconectarConexao(
  conexaoId: string,
  deps: DependenciasDaDesconexao = {},
): Promise<Desconexao> {
  const revogar = deps.revogar ?? (await revogadorDaOpenAi());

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

      const apagada = await tx.dukeConexaoChatgpt.updateMany({
        // Só a credencial que foi lida (e revogada) é apagada.
        where: {
          id: linha.id,
          refreshTokenCifrado: linha.refreshTokenCifrado,
        },
        data: {
          accessTokenCifrado: "",
          refreshTokenCifrado: "",
          idTokenCifrado: null,
          renovarAPartirDe: null,
          situacao: "DESCONECTADA",
          ultimoErro: revogada ? null : "revogacao_nao_confirmada",
        },
      });
      if (apagada.count === 0) return { tipo: "mudou" };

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
    // Dentro da transação cabem a espera por uma renovação em curso (até
    // 15 s) e a revogação (até 15 s). O teto deixa folga para as duas.
    { timeout: 45_000, maxWait: 30_000 },
  );
}
