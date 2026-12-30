import { db } from "@/server/db";

import { cifrar, decifrar } from "./cofre";
import { ErroDeTokens, renovarTokens, type RespostaDeTokens } from "./tokens";

/**
 * A RENOVAÇÃO — e a regra de uma por vez.
 *
 * O token de renovação é ROTATIVO: cada uso devolve um novo e mata o antigo.
 * Se duas renovações correrem juntas, uma delas usa um token já morto e a
 * OpenAI encerra a sessão inteira. Numa publicação do Dokploy, dois
 * contêineres ficam no ar ao mesmo tempo — então trava de memória não serve.
 *
 * A trava é do banco, por conexão: quem chega segundo espera, relê a linha e
 * encontra o token que o primeiro acabou de gravar.
 *
 * Limite conhecido: se a OpenAI aceitar a renovação e o processo morrer antes
 * de gravar, o token novo se perde e é preciso entrar de novo.
 */

/** Renova quando faltam menos de 10 minutos para o acesso vencer. */
export const MARGEM_MS = 10 * 60_000;

/** Sem uso, o servidor renova uma vez por dia para a sessão não morrer. */
export const INTERVALO_DE_VIDA_MS = 24 * 60 * 60_000;

export class SemConexao extends Error {
  constructor() {
    super("o Duke não tem conexão com o ChatGPT");
    this.name = "SemConexao";
  }
}

export class ConexaoPrecisaEntrar extends Error {
  constructor() {
    super("a conexão com o ChatGPT caiu: é preciso entrar de novo");
    this.name = "ConexaoPrecisaEntrar";
  }
}

export class OpenAiIndisponivel extends Error {
  constructor() {
    super("a OpenAI não respondeu à renovação");
    this.name = "OpenAiIndisponivel";
  }
}

export type DependenciasDaRenovacao = {
  agora?: () => Date;
  renovar?: (d: {
    clientId: string;
    refreshToken: string;
  }) => Promise<RespostaDeTokens>;
};

type Desfecho =
  | { tipo: "ok"; token: string }
  | { tipo: "sem-conexao" }
  | { tipo: "precisa-entrar" }
  | { tipo: "indisponivel" };

/**
 * Devolve um token de acesso válido, renovando se for preciso.
 *
 * `forcar` pede renovação mesmo com o acesso em dia (é o que o motor usa
 * depois de um 401). Nem forçado se renova antes de `earliest_refresh_at`,
 * a não ser que o acesso já tenha vencido.
 */
export async function tokenDeAcesso(
  conexaoId: string,
  opcoes: { forcar?: boolean } = {},
  deps: DependenciasDaRenovacao = {},
): Promise<string> {
  const agora = deps.agora ?? (() => new Date());
  const renovar = deps.renovar ?? ((d) => renovarTokens(d));

  // O desfecho SAI da transação em vez de virar exceção lá dentro: uma
  // exceção desfaria a marca de "precisa entrar".
  const desfecho = await db.$transaction(
    async (tx): Promise<Desfecho> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:renovacao:${conexaoId}`}, 0))`;

      const linha = await tx.dukeConexaoChatgpt.findUnique({
        where: { id: conexaoId },
      });
      if (!linha) return { tipo: "sem-conexao" };
      if (linha.situacao !== "ATIVA") return { tipo: "precisa-entrar" };

      const escopo = {
        organizacaoId: linha.organizacaoId,
        usuarioId: linha.usuarioId,
        conexaoId: linha.id,
      };
      const instante = agora();
      const falta = linha.expiraEm.getTime() - instante.getTime();
      const vencido = falta <= 0;
      const cedoDemais =
        !!linha.renovarAPartirDe && instante < linha.renovarAPartirDe;
      const precisa =
        vencido || ((opcoes.forcar || falta < MARGEM_MS) && !cedoDemais);

      if (!precisa) {
        return {
          tipo: "ok",
          token: decifrar(escopo, linha.accessTokenCifrado),
        };
      }

      let novos: RespostaDeTokens;
      try {
        novos = await renovar({
          clientId: linha.clientId,
          refreshToken: decifrar(escopo, linha.refreshTokenCifrado),
        });
      } catch (erro) {
        if (erro instanceof ErroDeTokens && erro.definitivo) {
          await tx.dukeConexaoChatgpt.update({
            where: { id: linha.id },
            data: { situacao: "PRECISA_ENTRAR", ultimoErro: erro.codigo },
          });
          return { tipo: "precisa-entrar" };
        }
        if (erro instanceof ErroDeTokens) return { tipo: "indisponivel" };
        throw erro;
      }

      // Acesso, validade, escopos e o novo token de renovação: juntos.
      await tx.dukeConexaoChatgpt.update({
        where: { id: linha.id },
        data: {
          accessTokenCifrado: cifrar(escopo, novos.accessToken),
          refreshTokenCifrado: cifrar(escopo, novos.refreshToken),
          idTokenCifrado: novos.idToken
            ? cifrar(escopo, novos.idToken)
            : linha.idTokenCifrado,
          expiraEm: new Date(
            instante.getTime() + novos.expiraEmSegundos * 1000,
          ),
          renovarAPartirDe: novos.renovarAPartirDe,
          renovadoEm: instante,
          escopos: novos.escopos.length ? novos.escopos : linha.escopos,
          ultimoErro: null,
        },
      });
      return { tipo: "ok", token: novos.accessToken };
    },
    // A chamada à OpenAI tem teto de 15 s; quem espera a trava espera isso.
    { timeout: 30_000, maxWait: 30_000 },
  );

  if (desfecho.tipo === "ok") return desfecho.token;
  if (desfecho.tipo === "sem-conexao") throw new SemConexao();
  if (desfecho.tipo === "precisa-entrar") throw new ConexaoPrecisaEntrar();
  throw new OpenAiIndisponivel();
}

type Vida = {
  conexaoId: string;
  resultado: "renovada" | "em-dia" | "precisa-entrar" | "indisponivel";
};

/**
 * A conferência de fundo. Renova a conexão que o servidor nunca renovou
 * (recém-importada) ou que está há 24 horas sem renovar. É o que mantém a
 * sessão viva dentro dos 30 dias quando o dono não fala com o Duke.
 *
 * Não faz inferência: só troca tokens.
 */
export async function manterSessaoViva(
  deps: DependenciasDaRenovacao = {},
): Promise<Vida[]> {
  const instante = (deps.agora ?? (() => new Date()))();
  const conexoes = await db.dukeConexaoChatgpt.findMany({
    where: { situacao: "ATIVA" },
    select: { id: true, renovadoEm: true, renovarAPartirDe: true },
    orderBy: { criadoEm: "asc" },
  });

  const saida: Vida[] = [];
  for (const conexao of conexoes) {
    const parada =
      !conexao.renovadoEm ||
      instante.getTime() - conexao.renovadoEm.getTime() >= INTERVALO_DE_VIDA_MS;
    const cedoDemais =
      !!conexao.renovarAPartirDe && instante < conexao.renovarAPartirDe;
    if (!parada || cedoDemais) {
      saida.push({ conexaoId: conexao.id, resultado: "em-dia" });
      continue;
    }
    try {
      await tokenDeAcesso(conexao.id, { forcar: true }, deps);
      saida.push({ conexaoId: conexao.id, resultado: "renovada" });
    } catch (erro) {
      saida.push({
        conexaoId: conexao.id,
        resultado:
          erro instanceof ConexaoPrecisaEntrar
            ? "precisa-entrar"
            : "indisponivel",
      });
    }
  }
  return saida;
}
