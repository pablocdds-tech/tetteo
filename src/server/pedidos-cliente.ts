import { Prisma } from "@prisma/client";
import { z } from "zod";
import { esquemaPedidoRecebido, nomeOrigemPedido } from "@/lib/pedido-recebido";
import { db } from "./db";

/**
 * OS PEDIDOS DE UM CLIENTE — leitura central, nunca escrita.
 *
 * O PDV é dono dos pedidos e o CRM é dono do cadastro. Quem atende precisa dos
 * dois juntos, e um App não importa de outro: a consulta mora aqui.
 *
 * Quem chama já autorizou a unidade e a leitura do PDV; os telefones vêm do
 * remetente atestado pelo canal, nunca de um número digitado na conversa.
 */

export type PedidoDoCliente = {
  id: string;
  origem: string;
  numero: string;
  criadoEm: string;
  modalidade: string;
  situacao: string;
  totalCentavos: number;
  itens: { nome: string; quantidade: number }[];
};
export type EnderecoDeEntrega = {
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
  referencia: string;
};
export type PedidosDoCliente = {
  pedidos: PedidoDoCliente[];
  /** Da entrega mais recente recebida: sugestão para o cadastro, não um fato. */
  ultimaEntrega: {
    destinatario: string | null;
    endereco: EnderecoDeEntrega;
  } | null;
};

export const JANELA_PEDIDOS_CLIENTE_DIAS = 180;
const LIMITE = 10;
const itensDaVenda = z.array(
  z.object({ nome: z.string(), quantidade: z.number() }),
);

export async function pedidosDoCliente(
  escopo: { organizacaoId: string; unidadeId: string },
  busca: { clienteId: string | null; telefones: string[] },
  agora = new Date(),
): Promise<PedidosDoCliente> {
  const { clienteId, telefones } = busca;
  if (!clienteId && !telefones.length)
    return { pedidos: [], ultimaEntrega: null };
  const desde = new Date(
    agora.getTime() - JANELA_PEDIDOS_CLIENTE_DIAS * 86_400_000,
  );
  // O PDV grava sem o 55; os canais externos mandam de qualquer jeito.
  const locais = telefones.map((telefone) => telefone.slice(2));
  const [vendas, recebidos] = await Promise.all([
    db.pdvVenda.findMany({
      where: {
        ...escopo,
        criadaEm: { gte: desde },
        pedido: { isNot: null },
        OR: [
          ...(clienteId ? [{ clienteId }] : []),
          ...locais.map((telefone) => ({
            // Venda já ligada a outro cadastro pertence a ele, mesmo que a
            // entrega tenha usado este telefone.
            clienteId: null,
            entrega: { path: ["telefone"], equals: telefone },
          })),
        ],
      },
      orderBy: [{ criadaEm: "desc" }, { id: "desc" }],
      take: LIMITE,
      select: {
        id: true,
        criadaEm: true,
        modalidade: true,
        totalCentavos: true,
        itens: true,
        pedido: { select: { numero: true, status: true } },
      },
    }),
    telefones.length
      ? db.$queryRaw<{ id: string }[]>(Prisma.sql`
          SELECT id FROM pedido_recebido
          WHERE "organizacaoId" = ${escopo.organizacaoId}
            AND "unidadeId" = ${escopo.unidadeId}
            AND "recebidoEm" >= ${desde}
            AND regexp_replace(conteudo->'entrega'->>'telefone', '\\D', '', 'g')
              IN (${Prisma.join([...telefones, ...locais])})
          ORDER BY "criadoNaOrigemEm" DESC, id DESC
          LIMIT ${LIMITE}`)
      : Promise.resolve([]),
  ]);
  const externos = recebidos.length
    ? await db.pedidoRecebido.findMany({
        where: { ...escopo, id: { in: recebidos.map((r) => r.id) } },
        orderBy: [{ criadoNaOrigemEm: "desc" }, { id: "desc" }],
        select: {
          id: true,
          origem: true,
          numeroOrigem: true,
          conteudo: true,
          pedidosPdv: { select: { status: true }, take: 1 },
        },
      })
    : [];
  let ultimaEntrega: PedidosDoCliente["ultimaEntrega"] = null;
  const deFora = externos.flatMap((registro) => {
    const lido = esquemaPedidoRecebido.safeParse(registro.conteudo);
    // Um registro fora do formato não derruba os demais pedidos do cliente.
    if (!lido.success) return [];
    const pedido = lido.data;
    if (pedido.entrega && !ultimaEntrega) {
      const e = pedido.entrega;
      ultimaEntrega = {
        destinatario: e.destinatario ?? pedido.cliente,
        endereco: {
          logradouro: e.logradouro,
          numero: e.numero,
          complemento: e.complemento,
          bairro: e.bairro,
          cidade: e.cidade,
          uf: e.uf,
          cep: e.cep,
          referencia: e.referencia,
        },
      };
    }
    return {
      id: registro.id,
      origem: nomeOrigemPedido(registro.origem),
      numero: registro.numeroOrigem,
      criadoEm: new Date(pedido.criadoEm).toISOString(),
      modalidade: pedido.modalidade,
      situacao: registro.pedidosPdv[0]?.status ?? pedido.etapa,
      totalCentavos: pedido.totalCentavos,
      itens: pedido.itens.map(({ nome, quantidade }) => ({ nome, quantidade })),
    };
  });
  const daCasa = vendas.map((venda) => {
    const itens = itensDaVenda.safeParse(venda.itens);
    return {
      id: venda.id,
      origem: nomeOrigemPedido("TETTEO"),
      numero: String(venda.pedido!.numero),
      criadoEm: venda.criadaEm.toISOString(),
      modalidade: venda.modalidade,
      situacao: venda.pedido!.status,
      totalCentavos: venda.totalCentavos,
      itens: itens.success ? itens.data : [],
    };
  });
  return {
    pedidos: [...daCasa, ...deFora]
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
      .slice(0, LIMITE),
    ultimaEntrega,
  };
}
