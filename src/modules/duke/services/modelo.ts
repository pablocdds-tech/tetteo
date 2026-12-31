import { z } from "zod";

import { FalhaDoMotor } from "@/server/agente/tipos";
import {
  escolherModelo,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  listarModelos,
  type ModeloDisponivel,
} from "@/server/ia/chatgpt-plano/modelos";
import {
  ConexaoPrecisaEntrar,
  OpenAiIndisponivel,
  SemConexao,
  tokenDeAcesso,
} from "@/server/ia/chatgpt-plano/renovacao";

import { donoPorEmail } from "./dono";

/**
 * O MODELO DO DUKE — ver a lista da conta e escolher.
 *
 * Nenhum nome de modelo é escrito no código: a lista vem da conta do dono, na
 * hora, com o token que o servidor guarda. Só entra na conexão um `slug` que
 * está nessa lista. Sem `modelo` no pedido, nada muda: só devolve a lista e o
 * modelo atual.
 */

export const corpoDoModelo = z
  .object({
    usuarioEmail: z.email().max(320),
    modelo: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export type ResultadoDoModelo =
  | {
      ok: true;
      modelo: string | null;
      mudou: boolean;
      disponiveis: ModeloDisponivel[];
    }
  | {
      ok: false;
      status: number;
      erro: string;
      disponiveis?: ModeloDisponivel[];
    };

const recusa = (status: number, erro: string): ResultadoDoModelo => ({
  ok: false,
  status,
  erro,
});

async function modelosDaConta(conexaoId: string): Promise<ModeloDisponivel[]> {
  return listarModelos(await tokenDeAcesso(conexaoId));
}

export async function modeloDoDuke(
  corpo: unknown,
  deps: { modelos?: (conexaoId: string) => Promise<ModeloDisponivel[]> } = {},
): Promise<ResultadoDoModelo> {
  const lido = corpoDoModelo.safeParse(corpo);
  if (!lido.success) return recusa(400, "formato inválido");

  const dono = await donoPorEmail(lido.data.usuarioEmail);
  if (!dono.ok) return recusa(dono.status, dono.erro);
  return modeloDaConexao(dono.conexao, lido.data.modelo, deps);
}

/**
 * O mesmo, para quem já sabe de quem é a conexão: a tela, que identifica o
 * dono pela sessão. Sem `pedido`, só lista.
 */
export async function modeloDaConexao(
  conexao: ConexaoDoDuke,
  pedido: string | undefined,
  deps: { modelos?: (conexaoId: string) => Promise<ModeloDisponivel[]> } = {},
): Promise<ResultadoDoModelo> {
  if (conexao.situacao !== "ATIVA") {
    return recusa(409, "a conexão com o ChatGPT precisa de um novo login");
  }

  let disponiveis: ModeloDisponivel[];
  try {
    disponiveis = await (deps.modelos ?? modelosDaConta)(conexao.id);
  } catch (erro) {
    if (erro instanceof ConexaoPrecisaEntrar || erro instanceof SemConexao) {
      return recusa(409, "a conexão com o ChatGPT precisa de um novo login");
    }
    if (erro instanceof OpenAiIndisponivel || erro instanceof FalhaDoMotor) {
      return recusa(503, "a OpenAI não devolveu a lista de modelos agora");
    }
    throw erro;
  }

  if (pedido === undefined) {
    return { ok: true, modelo: conexao.modelo, mudou: false, disponiveis };
  }
  if (!disponiveis.some((m) => m.slug === pedido)) {
    return {
      ok: false,
      status: 422,
      erro: "esse modelo não está na lista da conta",
      disponiveis,
    };
  }
  if (pedido !== conexao.modelo) {
    await escolherModelo({ conexaoId: conexao.id, modelo: pedido });
  }
  return {
    ok: true,
    modelo: pedido,
    mudou: pedido !== conexao.modelo,
    disponiveis,
  };
}
