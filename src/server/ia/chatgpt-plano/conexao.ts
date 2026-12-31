import { randomUUID } from "node:crypto";

import { db } from "@/server/db";

import { cifrar, type EscopoDoCofre } from "./cofre";
import type { Identidade } from "./id-token";
import type { RegistroDeCredencial } from "./registro";

/**
 * A CONEXÃO DO DUKE COM O CHATGPT, no banco.
 *
 * Uma por organização, com um dono. Quem decide SE a pessoa pode ser dona é o
 * App (`modules/duke`); aqui mora só a regra que não depende de permissão:
 * um Duke que já tem dono não muda de mão por importação.
 */

export class DukeJaTemDono extends Error {
  constructor() {
    super("o Duke desta organização já pertence a outra pessoa");
    this.name = "DukeJaTemDono";
  }
}

/** O que se pode ler da conexão. Nenhum token, nenhum texto cifrado. */
const CAMPOS = {
  id: true,
  organizacaoId: true,
  usuarioId: true,
  email: true,
  clientId: true,
  escopos: true,
  expiraEm: true,
  renovarAPartirDe: true,
  renovadoEm: true,
  modelo: true,
  situacao: true,
  ultimoErro: true,
} as const;

export type ConexaoDoDuke = {
  id: string;
  organizacaoId: string;
  usuarioId: string;
  email: string | null;
  clientId: string;
  escopos: string[];
  expiraEm: Date;
  renovarAPartirDe: Date | null;
  renovadoEm: Date | null;
  modelo: string | null;
  situacao: "ATIVA" | "PRECISA_ENTRAR" | "DESCONECTADA";
  ultimoErro: string | null;
};

export async function gravarImportacao(d: {
  organizacaoId: string;
  usuarioId: string;
  registro: RegistroDeCredencial;
  identidade: Identidade;
}): Promise<{ id: string; criada: boolean }> {
  return db.$transaction(async (tx) => {
    // Duas importações juntas não criam dois Dukes nem dois donos.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:conexao:${d.organizacaoId}`}, 0))`;

    const atual = await tx.dukeConexaoChatgpt.findUnique({
      where: { organizacaoId: d.organizacaoId },
      select: { id: true, usuarioId: true },
    });
    if (atual && atual.usuarioId !== d.usuarioId) throw new DukeJaTemDono();

    const id = atual?.id ?? randomUUID();
    const escopo: EscopoDoCofre = {
      organizacaoId: d.organizacaoId,
      usuarioId: d.usuarioId,
      conexaoId: id,
    };
    const dados = {
      emissor: d.registro.issuer,
      sujeito: d.identidade.sujeito,
      email: d.identidade.email ?? d.registro.email,
      clientId: d.registro.client_id,
      escopos: d.registro.scopes,
      accessTokenCifrado: cifrar(escopo, d.registro.access_token),
      refreshTokenCifrado: cifrar(escopo, d.registro.refresh_token),
      idTokenCifrado: cifrar(escopo, d.registro.id_token),
      expiraEm: new Date(
        Date.parse(d.registro.saved_at) + d.registro.expires_in * 1000,
      ),
      renovarAPartirDe: d.registro.earliest_refresh_at
        ? new Date(d.registro.earliest_refresh_at)
        : null,
      // Vazio de propósito: quem renova daqui em diante é o servidor.
      renovadoEm: null,
      situacao: "ATIVA" as const,
      ultimoErro: null,
    };

    if (atual) {
      await tx.dukeConexaoChatgpt.update({ where: { id }, data: dados });
    } else {
      await tx.dukeConexaoChatgpt.create({
        data: {
          id,
          organizacaoId: d.organizacaoId,
          usuarioId: d.usuarioId,
          ...dados,
        },
      });
    }

    await tx.auditoria.create({
      data: {
        organizacaoId: d.organizacaoId,
        usuarioId: d.usuarioId,
        entidade: "DukeConexaoChatgpt",
        entidadeId: id,
        acao: atual ? "ALTEROU" : "CRIOU",
        // Só o que identifica a conexão. Token nunca entra na auditoria.
        valoresDepois: {
          origem: "importacao",
          clientId: d.registro.client_id,
          sujeito: d.identidade.sujeito,
          escopos: d.registro.scopes,
        },
      },
    });

    return { id, criada: !atual };
  });
}

export async function conexaoDaOrganizacao(
  organizacaoId: string,
): Promise<ConexaoDoDuke | null> {
  return db.dukeConexaoChatgpt.findUnique({
    where: { organizacaoId },
    select: CAMPOS,
  });
}

/** A conexão de que a pessoa é DONA — o Duke dela, em qualquer situação. */
export async function conexaoDoDono(
  usuarioId: string,
): Promise<ConexaoDoDuke | null> {
  return db.dukeConexaoChatgpt.findFirst({
    where: { usuarioId },
    orderBy: { criadoEm: "asc" },
    select: CAMPOS,
  });
}

/**
 * Grava o modelo que o dono escolheu. Quem confere se o modelo existe na
 * conta dele é o App (`modules/duke`); aqui fica só a gravação, com auditoria.
 */
export async function escolherModelo(d: {
  conexaoId: string;
  modelo: string;
}): Promise<void> {
  await db.$transaction(async (tx) => {
    const atual = await tx.dukeConexaoChatgpt.findUnique({
      where: { id: d.conexaoId },
      select: { organizacaoId: true, usuarioId: true, modelo: true },
    });
    if (!atual) throw new Error("conexão do Duke não encontrada");
    await tx.dukeConexaoChatgpt.update({
      where: { id: d.conexaoId },
      data: { modelo: d.modelo },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: atual.organizacaoId,
        usuarioId: atual.usuarioId,
        entidade: "DukeConexaoChatgpt",
        entidadeId: d.conexaoId,
        acao: "ALTEROU",
        valoresAntes: { modelo: atual.modelo },
        valoresDepois: { modelo: d.modelo },
      },
    });
  });
}

/**
 * O aviso "você está usando o seu plano do ChatGPT" aparece uma vez: até o
 * dono dizer que entendeu. Entrar de novo não o traz de volta.
 */
export async function avisoDoPlanoVistoEm(
  conexaoId: string,
): Promise<Date | null> {
  const linha = await db.dukeConexaoChatgpt.findUnique({
    where: { id: conexaoId },
    select: { avisoVistoEm: true },
  });
  return linha?.avisoVistoEm ?? null;
}

export async function marcarAvisoDoPlanoVisto(
  conexaoId: string,
  agora: Date = new Date(),
): Promise<void> {
  await db.dukeConexaoChatgpt.updateMany({
    where: { id: conexaoId, avisoVistoEm: null },
    data: { avisoVistoEm: agora },
  });
}
