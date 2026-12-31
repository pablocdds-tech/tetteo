import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import {
  conexaoDaOrganizacao,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";

import { PERMISSAO_DUKE } from "../permissoes";

/**
 * QUEM ABRE O PAINEL DO DUKE.
 *
 * Ter `duke.usar` é necessário, mas não basta: o painel, o histórico e toda
 * ação da tela pertencem ao DONO do Duke, como pessoa. Outro diretor tem
 * todas as permissões e mesmo assim não vê nada.
 *
 * Toda rota da tela começa por aqui. A resposta nunca carrega dado do Duke
 * para quem não é o dono — só o fato de que ele não é.
 */

export type AcessoAoDuke =
  | { tipo: "dono"; conexao: ConexaoDoDuke }
  /** A organização ainda não tem Duke: quem pode ser o dono vê como conectar. */
  | { tipo: "sem-duke" }
  | { tipo: "de-outra-pessoa" }
  | { tipo: "sem-permissao" };

export async function acessoAoDuke(
  sessao: Pick<ContextoSessao, "permissoes"> & {
    usuario: { id: string };
    organizacao: { id: string };
  },
): Promise<AcessoAoDuke> {
  if (!pode(sessao, PERMISSAO_DUKE)) return { tipo: "sem-permissao" };
  const conexao = await conexaoDaOrganizacao(sessao.organizacao.id);
  if (!conexao) return { tipo: "sem-duke" };
  if (conexao.usuarioId !== sessao.usuario.id) {
    return { tipo: "de-outra-pessoa" };
  }
  return { tipo: "dono", conexao };
}
