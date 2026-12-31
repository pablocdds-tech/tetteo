import { db } from "@/server/db";

import type { MensagemDoHistorico } from "../schemas/historico";

/**
 * O HISTÓRICO DO DUKE — as conversas de um canal, para a tela do dono.
 *
 * Quem chama já conferiu que a pessoa é a dona do canal: aqui a única chave é
 * o canal. Só leitura.
 *
 * O resultado bruto das consultas NÃO sai daqui. Ele fica no banco para o
 * modelo; na tela aparecem o nome da consulta, o que foi pedido, se deu certo
 * e quanto demorou.
 */

export type ConversaDoHistorico = {
  id: string;
  iniciadaEm: Date;
  ultimaMensagemEm: Date;
  encerradaEm: Date | null;
  motivoDoEncerramento: string | null;
  mensagens: MensagemDoHistorico[];
};

export const CONVERSAS_POR_PAGINA = 20;

export async function historicoDoCanal(
  canalId: string,
  o: { limite?: number; antesDe?: Date | null } = {},
): Promise<{ conversas: ConversaDoHistorico[]; haMais: boolean }> {
  const limite = Math.min(Math.max(o.limite ?? CONVERSAS_POR_PAGINA, 1), 50);
  const linhas = await db.dukeConversa.findMany({
    where: {
      canalId,
      ...(o.antesDe ? { ultimaMensagemEm: { lt: o.antesDe } } : {}),
    },
    orderBy: { ultimaMensagemEm: "desc" },
    take: limite + 1,
    select: {
      id: true,
      iniciadaEm: true,
      ultimaMensagemEm: true,
      encerradaEm: true,
      motivoDoEncerramento: true,
    },
  });
  const pagina = linhas.slice(0, limite);
  if (pagina.length === 0) return { conversas: [], haMais: false };

  const mensagens = await db.dukeMensagem.findMany({
    where: { conversaId: { in: pagina.map((c) => c.id) } },
    orderBy: [{ conversaId: "asc" }, { ordem: "asc" }],
    select: {
      conversaId: true,
      ordem: true,
      direcao: true,
      tipo: true,
      texto: true,
      ferramenta: true,
      entrada: true,
      ok: true,
      duracaoMs: true,
      modelo: true,
      tokensDeEntrada: true,
      tokensDeSaida: true,
      criadoEm: true,
    },
  });
  const porConversa = new Map<string, MensagemDoHistorico[]>();
  for (const { conversaId, ...mensagem } of mensagens) {
    const lista = porConversa.get(conversaId) ?? [];
    lista.push(mensagem);
    porConversa.set(conversaId, lista);
  }
  return {
    conversas: pagina.map((c) => ({
      ...c,
      mensagens: porConversa.get(c.id) ?? [],
    })),
    haMais: linhas.length > limite,
  };
}

/** A última coisa que o Duke disse ao dono neste canal. */
export async function ultimaSaidaDoCanal(
  canalId: string,
): Promise<{ tipo: string; texto: string | null; criadoEm: Date } | null> {
  const recentes = await db.dukeConversa.findMany({
    where: { canalId },
    orderBy: { ultimaMensagemEm: "desc" },
    take: 3,
    select: { id: true },
  });
  if (recentes.length === 0) return null;
  return db.dukeMensagem.findFirst({
    where: { conversaId: { in: recentes.map((c) => c.id) }, direcao: "SAIDA" },
    orderBy: { criadoEm: "desc" },
    select: { tipo: true, texto: true, criadoEm: true },
  });
}
