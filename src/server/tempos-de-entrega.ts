import { esquemaPedidoRecebido } from "@/lib/pedido-recebido";
import { db } from "./db";

/**
 * AS HORAS DE CADA ETAPA DOS PEDIDOS — leitura central, nunca escrita.
 *
 * O PDV é dono dos pedidos; a página de links só precisa das horas para dizer
 * quanto tempo a entrega está levando. Daqui não sai nome, telefone, endereço,
 * item nem valor.
 */
export type HorasDoPedido = {
  id: string;
  entrega: boolean;
  cancelado: boolean;
  agendado: boolean;
  criadoEm: Date;
  prontoEm: Date | null;
  saiuEm: Date | null;
  entregueEm: Date | null;
};

const LIMITE = 1000;
const modalidadeRecebida = esquemaPedidoRecebido.pick({ modalidade: true });

export async function horasDosPedidos(
  escopo: { organizacaoId: string; unidadeId: string },
  desde: Date,
): Promise<HorasDoPedido[]> {
  const { organizacaoId, unidadeId } = escopo;
  const pedidos = await db.pdvPedido.findMany({
    where: { organizacaoId, unidadeId, criadoEm: { gte: desde } },
    orderBy: { criadoEm: "desc" },
    take: LIMITE,
    select: {
      id: true,
      status: true,
      criadoEm: true,
      prontoEm: true,
      saiuEntregaEm: true,
      entregueEm: true,
      canceladoEm: true,
      agendadoPara: true,
      venda: { select: { modalidade: true } },
      recebido: { select: { criadoNaOrigemEm: true, conteudo: true } },
      eventos: {
        where: {
          para: { in: ["AGUARDANDO_COLETA", "SAIU_ENTREGA", "ENTREGUE"] },
        },
        orderBy: { criadoEm: "asc" },
        select: { para: true, criadoEm: true },
      },
    },
  });
  return pedidos.map((p) => {
    // O campo do pedido é regravado a cada aviso da origem: "entregue" vira a
    // hora do fechamento, no fim da noite. O histórico guarda a primeira vez.
    const primeira = (para: string, campo: Date | null) => {
      const evento = p.eventos.find((e) => e.para === para)?.criadoEm ?? null;
      return evento && campo
        ? new Date(Math.min(evento.getTime(), campo.getTime()))
        : campo;
    };
    const recebido = p.recebido
      ? modalidadeRecebida.safeParse(p.recebido.conteudo)
      : null;
    return {
      id: p.id,
      entrega:
        (recebido?.success ? recebido.data.modalidade : p.venda?.modalidade) ===
        "ENTREGA",
      cancelado: p.canceladoEm !== null || p.status === "CANCELADO",
      agendado: p.agendadoPara !== null,
      criadoEm: p.recebido?.criadoNaOrigemEm ?? p.criadoEm,
      prontoEm: primeira("AGUARDANDO_COLETA", p.prontoEm),
      saiuEm: primeira("SAIU_ENTREGA", p.saiuEntregaEm),
      entregueEm: primeira("ENTREGUE", p.entregueEm),
    };
  });
}
