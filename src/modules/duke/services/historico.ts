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
  /** Respostas desta conversa que não tiveram a entrega confirmada. */
  enviosNaoConfirmados: number;
};

/**
 * Envio INCERTO saiu sem confirmação (pode ter chegado ou não) e nunca é
 * repetido; envio que FALHOU comprovadamente não saiu, depois das tentativas.
 */
const NAO_CONFIRMADOS = ["INCERTO", "FALHOU"] as const;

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
  const envios = await db.dukeSaida.groupBy({
    by: ["conversaId"],
    where: {
      canalId,
      conversaId: { in: pagina.map((c) => c.id) },
      situacao: { in: [...NAO_CONFIRMADOS] },
    },
    _count: { _all: true },
  });
  const naoConfirmados = new Map(
    envios.map((e) => [e.conversaId, e._count._all]),
  );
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
      enviosNaoConfirmados: naoConfirmados.get(c.id) ?? 0,
    })),
    haMais: linhas.length > limite,
  };
}

/**
 * Quantas respostas não tiveram a entrega confirmada desde uma data. É o que
 * a tela mostra quando o Evolution ou o número falham: só a contagem, nunca o
 * texto da resposta.
 */
export async function enviosNaoConfirmadosDoCanal(
  canalId: string,
  desde: Date,
): Promise<{ incertos: number; falhos: number; ultimoEm: Date | null }> {
  const grupos = await db.dukeSaida.groupBy({
    by: ["situacao"],
    where: {
      canalId,
      situacao: { in: [...NAO_CONFIRMADOS] },
      criadoEm: { gte: desde },
    },
    _count: { _all: true },
    _max: { criadoEm: true },
  });
  const de = (situacao: (typeof NAO_CONFIRMADOS)[number]) =>
    grupos.find((g) => g.situacao === situacao);
  const datas = grupos
    .map((g) => g._max.criadoEm)
    .filter((d): d is Date => d !== null);
  return {
    incertos: de("INCERTO")?._count._all ?? 0,
    falhos: de("FALHOU")?._count._all ?? 0,
    ultimoEm: datas.length
      ? new Date(Math.max(...datas.map((d) => d.getTime())))
      : null,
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
