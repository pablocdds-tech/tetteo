import { z } from "zod";

import { pode } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { ESCOPO_DO_PLANO } from "@/server/ia/chatgpt-plano/constantes";
import {
  DukeJaTemDono,
  gravarImportacao,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  IdTokenInvalido,
  validarIdToken,
  type Identidade,
  type Jwks,
} from "@/server/ia/chatgpt-plano/id-token";
import { registroDeCredencial } from "@/server/ia/chatgpt-plano/registro";

import { PERMISSAO_DUKE } from "../permissoes";

/**
 * A IMPORTAÇÃO DA CREDENCIAL — quem pode virar o dono do Duke.
 *
 * O registro chega do computador do dono, depois do login oficial. Nada do
 * que ele diz é aceito de graça: o servidor refaz a validação do ID token,
 * confere o escopo de uso do plano e decide, pelo cadastro do Tetteo, se a
 * pessoa indicada pode ser a dona.
 *
 * As recusas dizem o motivo em português e nunca devolvem dado do registro.
 */

export const corpoDaImportacao = z
  .object({
    usuarioEmail: z.email().max(320),
    organizacaoId: z.string().min(1).max(64).optional(),
    registro: registroDeCredencial,
  })
  .strict();

export type ResultadoDaImportacao =
  | { ok: true; conexaoId: string; criada: boolean }
  | { ok: false; status: number; erro: string };

const recusa = (status: number, erro: string): ResultadoDaImportacao => ({
  ok: false,
  status,
  erro,
});

/** As organizações em que a pessoa tem `duke.usar` NA REDE INTEIRA. */
async function organizacoesPermitidas(usuarioId: string): Promise<string[]> {
  const acessos = await db.acesso.findMany({
    where: {
      usuarioId,
      status: "ATIVO",
      excluidoEm: null,
      // Só acesso de rede. O Duke enxerga a operação inteira; permissão
      // restrita a uma loja não o concede.
      unidadeId: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
    select: {
      organizacaoId: true,
      papel: { select: { permissoes: { select: { chave: true } } } },
    },
  });
  const porOrganizacao = new Map<string, Set<string>>();
  for (const acesso of acessos) {
    const permissoes =
      porOrganizacao.get(acesso.organizacaoId) ?? new Set<string>();
    for (const p of acesso.papel.permissoes) permissoes.add(p.chave);
    porOrganizacao.set(acesso.organizacaoId, permissoes);
  }
  return [...porOrganizacao]
    .filter(([, permissoes]) => pode({ permissoes }, PERMISSAO_DUKE))
    .map(([organizacaoId]) => organizacaoId);
}

export async function importarCredencial(
  corpo: unknown,
  deps: { jwks: () => Promise<Jwks>; agora?: () => Date },
): Promise<ResultadoDaImportacao> {
  const lido = corpoDaImportacao.safeParse(corpo);
  if (!lido.success) return recusa(400, "formato inválido");
  const { usuarioEmail, organizacaoId, registro } = lido.data;

  if (!registro.scopes.includes(ESCOPO_DO_PLANO)) {
    return recusa(422, "o login não concedeu o uso do plano do ChatGPT");
  }

  let jwks: Jwks;
  try {
    jwks = await deps.jwks();
  } catch {
    return recusa(503, "não foi possível conferir a identidade agora");
  }

  let identidade: Identidade;
  try {
    identidade = validarIdToken(registro.id_token, {
      jwks,
      clientId: registro.client_id,
      agora: deps.agora?.(),
    });
  } catch (erro) {
    if (erro instanceof IdTokenInvalido) {
      return recusa(422, "o ID token do registro não é válido");
    }
    throw erro;
  }
  if (identidade.sujeito !== registro.subject) {
    return recusa(422, "o registro não pertence à conta do ID token");
  }

  const usuario = await db.usuario.findFirst({
    where: {
      email: { equals: usuarioEmail, mode: "insensitive" },
      status: "ATIVO",
      excluidoEm: null,
    },
    select: { id: true },
  });
  if (!usuario) return recusa(404, "usuário do Tetteo não encontrado");

  const permitidas = await organizacoesPermitidas(usuario.id);
  let destino: string;
  if (organizacaoId) {
    if (!permitidas.includes(organizacaoId)) {
      return recusa(
        403,
        "essa pessoa não pode ser a dona do Duke nessa organização",
      );
    }
    destino = organizacaoId;
  } else if (permitidas.length === 0) {
    return recusa(403, "essa pessoa não tem a permissão duke.usar na rede");
  } else if (permitidas.length > 1) {
    return recusa(
      409,
      "a pessoa tem a permissão em mais de uma organização: informe qual",
    );
  } else {
    destino = permitidas[0];
  }

  try {
    const gravada = await gravarImportacao({
      organizacaoId: destino,
      usuarioId: usuario.id,
      registro,
      identidade,
    });
    return { ok: true, conexaoId: gravada.id, criada: gravada.criada };
  } catch (erro) {
    if (erro instanceof DukeJaTemDono) {
      return recusa(409, "o Duke desta organização já pertence a outra pessoa");
    }
    throw erro;
  }
}
