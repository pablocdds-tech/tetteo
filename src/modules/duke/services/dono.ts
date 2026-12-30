import { db } from "@/server/db";
import {
  conexaoDoDono,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";

/**
 * O DONO DO DUKE, A PARTIR DO LOGIN DELE NO TETTEO.
 *
 * Os comandos que o dono roda do computador (escolher o modelo, fazer a
 * pergunta de prova) dizem quem ele é pelo e-mail de login. Aqui o e-mail vira
 * a conexão de que essa pessoa é dona — ou uma recusa, sem dizer mais nada.
 */
export type DonoDoDuke =
  | { ok: true; conexao: ConexaoDoDuke }
  | { ok: false; status: 404; erro: string };

export async function donoPorEmail(usuarioEmail: string): Promise<DonoDoDuke> {
  const usuario = await db.usuario.findFirst({
    where: {
      email: { equals: usuarioEmail, mode: "insensitive" },
      status: "ATIVO",
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!usuario) {
    return { ok: false, status: 404, erro: "usuário do Tetteo não encontrado" };
  }
  const conexao = await conexaoDoDono(usuario.id);
  if (!conexao) {
    return {
      ok: false,
      status: 404,
      erro: "essa pessoa não é dona de um Duke",
    };
  }
  return { ok: true, conexao };
}
