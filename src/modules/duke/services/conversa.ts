import type { Prisma } from "@prisma/client";

import type { ItemDeEntrada } from "@/server/agente/tipos";
import { db } from "@/server/db";

import { assuntoVenceu } from "../schemas/assunto";

/**
 * A CONVERSA DO DUKE — o assunto que vai ao modelo e o registro do que houve.
 *
 * `itens` é a conversa exatamente como o modelo a recebe, com o que ele
 * devolveu do jeito que veio; só cresce quando o ciclo termina em resposta.
 * `DukeMensagem` é o registro legível: o que o dono escreveu, cada consulta,
 * a resposta e os avisos.
 */

export type ConversaDoDuke = {
  id: string;
  canalId: string;
  itens: ItemDeEntrada[];
  ultimaMensagemEm: Date;
};

export type MotivoDoEncerramento = "SILENCIO" | "PEDIDO" | "TAMANHO";

export type RegistroDeMensagem = {
  direcao: "ENTRADA" | "SAIDA" | "INTERNA";
  /**
   * AUDIO: o texto é a transcrição. FOTO: o texto é a marca e a legenda. Em
   * nenhum dos dois o arquivo é guardado.
   */
  tipo: "TEXTO" | "AUDIO" | "FOTO" | "FERRAMENTA" | "AVISO";
  texto?: string | null;
  ferramenta?: string;
  entrada?: string;
  resultado?: string;
  ok?: boolean;
  duracaoMs?: number;
  modelo?: string;
  tokensDeEntrada?: number;
  tokensDeSaida?: number;
};

const paraConversa = (linha: {
  id: string;
  canalId: string;
  itens: Prisma.JsonValue;
  ultimaMensagemEm: Date;
}): ConversaDoDuke => ({
  id: linha.id,
  canalId: linha.canalId,
  itens: Array.isArray(linha.itens)
    ? (linha.itens as unknown as ItemDeEntrada[])
    : [],
  ultimaMensagemEm: linha.ultimaMensagemEm,
});

const CAMPOS = {
  id: true,
  canalId: true,
  itens: true,
  ultimaMensagemEm: true,
} as const;

export async function encerrarConversa(
  conversaId: string,
  motivo: MotivoDoEncerramento,
  agora: Date,
): Promise<void> {
  await db.dukeConversa.updateMany({
    where: { id: conversaId, encerradaEm: null },
    data: { encerradaEm: agora, motivoDoEncerramento: motivo },
  });
}

/**
 * A conversa em que a próxima mensagem entra. A aberta continua, a não ser
 * que o dono tenha pedido assunto novo ou que tenham passado 3 horas de
 * silêncio: aí ela é encerrada e nasce outra, vazia.
 */
export async function conversaParaResponder(d: {
  canalId: string;
  agora: Date;
  recomecar: boolean;
}): Promise<{ conversa: ConversaDoDuke; nova: boolean }> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:conversa:${d.canalId}`}, 0))`;
    const aberta = await tx.dukeConversa.findFirst({
      where: { canalId: d.canalId, encerradaEm: null },
      orderBy: { iniciadaEm: "desc" },
      select: CAMPOS,
    });
    if (aberta) {
      const venceu = assuntoVenceu(aberta.ultimaMensagemEm, d.agora);
      if (!d.recomecar && !venceu) {
        return { conversa: paraConversa(aberta), nova: false };
      }
      await tx.dukeConversa.update({
        where: { id: aberta.id },
        data: {
          encerradaEm: d.agora,
          motivoDoEncerramento: d.recomecar ? "PEDIDO" : "SILENCIO",
        },
      });
    }
    const criada = await tx.dukeConversa.create({
      data: { canalId: d.canalId, ultimaMensagemEm: d.agora },
      select: CAMPOS,
    });
    return { conversa: paraConversa(criada), nova: true };
  });
}

/**
 * Grava um turno: acrescenta à conversa do modelo os itens novos (só quando
 * houve resposta) e ao registro as mensagens, numeradas em ordem.
 */
export async function gravarTurno(d: {
  conversaId: string;
  agora: Date;
  itensNovos: ItemDeEntrada[];
  mensagens: RegistroDeMensagem[];
}): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`duke:turno:${d.conversaId}`}, 0))`;
    const atual = await tx.dukeConversa.findUniqueOrThrow({
      where: { id: d.conversaId },
      select: { itens: true, proximaOrdem: true },
    });
    const itens = [
      ...(Array.isArray(atual.itens) ? atual.itens : []),
      ...(d.itensNovos as unknown as Prisma.JsonArray),
    ];
    await tx.dukeMensagem.createMany({
      data: d.mensagens.map((mensagem, i) => ({
        conversaId: d.conversaId,
        ordem: atual.proximaOrdem + i,
        direcao: mensagem.direcao,
        tipo: mensagem.tipo,
        texto: mensagem.texto ?? null,
        ferramenta: mensagem.ferramenta,
        entrada: mensagem.entrada,
        resultado: mensagem.resultado,
        ok: mensagem.ok,
        duracaoMs: mensagem.duracaoMs,
        modelo: mensagem.modelo,
        tokensDeEntrada: mensagem.tokensDeEntrada,
        tokensDeSaida: mensagem.tokensDeSaida,
        criadoEm: d.agora,
      })),
    });
    await tx.dukeConversa.update({
      where: { id: d.conversaId },
      data: {
        itens: itens as Prisma.InputJsonValue,
        proximaOrdem: atual.proximaOrdem + d.mensagens.length,
        ultimaMensagemEm: d.agora,
      },
    });
  });
}
