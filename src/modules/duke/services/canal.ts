import { randomBytes, randomUUID } from "node:crypto";

import { db } from "@/server/db";
import { cifrar, decifrar } from "@/server/ia/chatgpt-plano/cofre";
import type { ConexaoDoDuke } from "@/server/ia/chatgpt-plano/conexao";

/**
 * O NÚMERO DE WHATSAPP DO DUKE.
 *
 * Um por organização, do mesmo dono da conexão com o ChatGPT. A instância do
 * Evolution é exclusiva do Duke: enquanto ela ainda atender clientes numa
 * conta de Atendimentos, o Tetteo recusa a ligação — a conversa do dono
 * apareceria na caixa da equipe.
 *
 * O segredo do webhook fica cifrado como os tokens, amarrado a esta linha.
 */

export type CanalDoDuke = {
  id: string;
  organizacaoId: string;
  usuarioId: string;
  instancia: string;
  pausado: boolean;
  unidadePadraoId: string | null;
  webhookVistoEm: Date | null;
  quedaAvisadaEm: Date | null;
  tetoAvisadoEm: Date | null;
};

const CAMPOS = {
  id: true,
  organizacaoId: true,
  usuarioId: true,
  instancia: true,
  pausado: true,
  unidadePadraoId: true,
  webhookVistoEm: true,
  quedaAvisadaEm: true,
  tetoAvisadoEm: true,
} as const;

const escopoDoSegredo = (c: {
  id: string;
  organizacaoId: string;
  usuarioId: string;
}) => ({
  organizacaoId: c.organizacaoId,
  usuarioId: c.usuarioId,
  conexaoId: c.id,
});

export const NOME_DE_INSTANCIA = /^[A-Za-z0-9_.-]{1,100}$/;

export async function canalDoDono(
  usuarioId: string,
): Promise<CanalDoDuke | null> {
  return db.dukeCanalWhatsapp.findFirst({
    where: { usuarioId },
    select: CAMPOS,
  });
}

/**
 * O canal DESTA conexão: o da organização dela, e só se for do mesmo dono. É
 * o que a tela usa, porque ela sabe em qual organização a sessão está.
 */
export async function canalDaConexao(conexao: {
  organizacaoId: string;
  usuarioId: string;
}): Promise<CanalDoDuke | null> {
  return db.dukeCanalWhatsapp.findFirst({
    where: {
      organizacaoId: conexao.organizacaoId,
      usuarioId: conexao.usuarioId,
    },
    select: CAMPOS,
  });
}

export async function canalPorId(id: string): Promise<CanalDoDuke | null> {
  return db.dukeCanalWhatsapp.findUnique({ where: { id }, select: CAMPOS });
}

/** O canal e o segredo do webhook, decifrado. Só a rota de entrada usa. */
export async function canalComSegredo(
  id: string,
): Promise<{ canal: CanalDoDuke; segredo: string } | null> {
  const linha = await db.dukeCanalWhatsapp.findUnique({
    where: { id },
    select: { ...CAMPOS, segredoDoWebhookCifrado: true },
  });
  if (!linha) return null;
  const { segredoDoWebhookCifrado, ...canal } = linha;
  return {
    canal,
    segredo: decifrar(escopoDoSegredo(canal), segredoDoWebhookCifrado),
  };
}

export type ContaDeAtendimento = {
  nome: string;
  instancia: string;
  /** A conta ainda atende: a IA ou as respostas da equipe estão ligadas. */
  atendendo: boolean;
  deOutraPessoa: boolean;
  deOutraOrganizacao: boolean;
};

function instanciaDaConexao(settings: unknown): string | null {
  if (!settings || typeof settings !== "object") return null;
  const instance = (settings as { instance?: unknown }).instance;
  return typeof instance === "string" ? instance : null;
}

/** As contas de Atendimentos que usam instâncias do Evolution, vistas pelo dono. */
async function contasDeAtendimento(
  organizacaoId: string,
  usuarioId: string,
): Promise<ContaDeAtendimento[]> {
  const conexoes = await db.avChannelConnection.findMany({
    select: {
      settings: true,
      account: {
        select: {
          name: true,
          organizationId: true,
          active: true,
          teamRepliesEnabled: true,
          privateToUserId: true,
        },
      },
    },
  });
  return conexoes.flatMap((c) => {
    const instancia = instanciaDaConexao(c.settings);
    if (!instancia) return [];
    return [
      {
        nome: c.account.name,
        instancia,
        atendendo: c.account.active || c.account.teamRepliesEnabled,
        deOutraPessoa:
          c.account.privateToUserId !== null &&
          c.account.privateToUserId !== usuarioId,
        deOutraOrganizacao: c.account.organizationId !== organizacaoId,
      },
    ];
  });
}

/**
 * As contas de Atendimentos que são só do dono: é de uma delas que o número
 * do Duke sai. Serve para o comando mostrar de onde escolher.
 */
export async function contasParticularesDoDono(
  organizacaoId: string,
  usuarioId: string,
): Promise<{ nome: string; instancia: string; atendendo: boolean }[]> {
  const conexoes = await db.avChannelConnection.findMany({
    where: { organizationId: organizacaoId },
    select: {
      settings: true,
      account: {
        select: {
          name: true,
          active: true,
          teamRepliesEnabled: true,
          privateToUserId: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  return conexoes.flatMap((c) => {
    const instancia = instanciaDaConexao(c.settings);
    if (!instancia || c.account.privateToUserId !== usuarioId) return [];
    return [
      {
        nome: c.account.name,
        instancia,
        atendendo: c.account.active || c.account.teamRepliesEnabled,
      },
    ];
  });
}

export type LigacaoDoCanal =
  | { ok: true; canal: CanalDoDuke; segredo: string; criado: boolean }
  | { ok: false; status: number; erro: string };

const recusa = (status: number, erro: string): LigacaoDoCanal => ({
  ok: false,
  status,
  erro,
});

/**
 * Liga o Duke a uma instância do Evolution e gera um segredo NOVO para o
 * webhook. Quem chama ainda precisa configurar o webhook na instância com
 * esse segredo: aqui não se fala com o Evolution.
 */
export async function ligarCanal(d: {
  conexao: ConexaoDoDuke;
  instancia: string;
  env?: Record<string, string | undefined>;
}): Promise<LigacaoDoCanal> {
  const { conexao } = d;
  const env = d.env ?? process.env;
  const instancia = d.instancia.trim();
  if (!NOME_DE_INSTANCIA.test(instancia)) {
    return recusa(400, "nome de instância inválido");
  }
  // As instâncias dos avisos da equipe e das compras não mudam de dono.
  if (
    [env.EVOLUTION_INSTANCIA, env.COMPRAS_EVOLUTION_INSTANCIA].some(
      (reservada) => reservada?.trim() === instancia,
    )
  ) {
    return recusa(409, "essa instância é usada por outra parte do Tetteo");
  }

  for (const conta of await contasDeAtendimento(
    conexao.organizacaoId,
    conexao.usuarioId,
  )) {
    if (conta.instancia !== instancia) continue;
    if (conta.deOutraOrganizacao || conta.deOutraPessoa) {
      return recusa(
        409,
        "essa instância pertence a outra conta de Atendimentos",
      );
    }
    if (conta.atendendo) {
      return recusa(
        409,
        `essa instância ainda atende na conta "${conta.nome}" de Atendimentos: desligue a IA e as respostas da equipe dessa conta antes`,
      );
    }
  }

  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:canal:${conexao.organizacaoId}`}, 0))`;
      const atual = await tx.dukeCanalWhatsapp.findUnique({
        where: { organizacaoId: conexao.organizacaoId },
        select: { id: true, instancia: true },
      });
      const id = atual?.id ?? randomUUID();
      const segredo = randomBytes(32).toString("hex");
      const dados = {
        usuarioId: conexao.usuarioId,
        instancia,
        segredoDoWebhookCifrado: cifrar(
          escopoDoSegredo({
            id,
            organizacaoId: conexao.organizacaoId,
            usuarioId: conexao.usuarioId,
          }),
          segredo,
        ),
      };
      const canal = atual
        ? await tx.dukeCanalWhatsapp.update({
            where: { id },
            data: dados,
            select: CAMPOS,
          })
        : await tx.dukeCanalWhatsapp.create({
            data: { id, organizacaoId: conexao.organizacaoId, ...dados },
            select: CAMPOS,
          });
      await tx.auditoria.create({
        data: {
          organizacaoId: conexao.organizacaoId,
          usuarioId: conexao.usuarioId,
          entidade: "DukeCanalWhatsapp",
          entidadeId: id,
          acao: atual ? "ALTEROU" : "CRIOU",
          // O segredo nunca entra na auditoria.
          valoresAntes: atual ? { instancia: atual.instancia } : undefined,
          valoresDepois: { instancia },
        },
      });
      return { ok: true as const, canal, segredo, criado: !atual };
    });
  } catch (erro) {
    // A mesma instância já é o número de outro Duke.
    if ((erro as { code?: string }).code === "P2002") {
      return recusa(409, "essa instância já é o número de outro Duke");
    }
    throw erro;
  }
}

export async function pausarCanal(
  canal: CanalDoDuke,
  pausado: boolean,
): Promise<void> {
  if (canal.pausado === pausado) return;
  await db.$transaction([
    db.dukeCanalWhatsapp.update({
      where: { id: canal.id },
      data: { pausado },
    }),
    db.auditoria.create({
      data: {
        organizacaoId: canal.organizacaoId,
        usuarioId: canal.usuarioId,
        entidade: "DukeCanalWhatsapp",
        entidadeId: canal.id,
        acao: "ALTEROU",
        valoresAntes: { pausado: canal.pausado },
        valoresDepois: { pausado },
      },
    }),
  ]);
}

export async function definirUnidadePadrao(
  canalId: string,
  unidadePadraoId: string | null,
): Promise<void> {
  await db.dukeCanalWhatsapp.update({
    where: { id: canalId },
    data: { unidadePadraoId },
  });
}

export async function marcarWebhookVisto(
  canalId: string,
  agora: Date,
): Promise<void> {
  await db.dukeCanalWhatsapp.update({
    where: { id: canalId },
    data: { webhookVistoEm: agora },
  });
}

/** Os avisos que saem uma vez por ocorrência: a queda e o teto de mensagens. */
export async function marcarAviso(
  canalId: string,
  aviso: "quedaAvisadaEm" | "tetoAvisadoEm",
  quando: Date | null,
): Promise<void> {
  await db.dukeCanalWhatsapp.update({
    where: { id: canalId },
    data: { [aviso]: quando },
  });
}
