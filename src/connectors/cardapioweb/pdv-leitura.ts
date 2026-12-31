import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ErroCw } from "./config";
import type { PedidoParaEnviarCw } from "./pedido-saida";
import type { MarcoTetteo } from "./status";

/**
 * Leitura do pedido do PDV para envio. O conector só lê o dado do App dono
 * (nunca escreve nele) e traduz para o contrato interno `PedidoParaEnviarCw`.
 */
const centavos = z.number().int().nonnegative();
const itemVenda = z.object({
  produtoId: z.string(),
  nome: z.string(),
  quantidade: z.number().int().positive(),
  opcoes: z.array(z.string()).default([]),
  observacao: z.string().default(""),
  totalCentavos: centavos,
  complementos: z
    .array(z.object({ grupo: z.string(), nome: z.string() }))
    .default([]),
});
const pagamentoVenda = z.object({ forma: z.string(), valorCentavos: centavos });
const entregaVenda = z.object({
  destinatario: z.string().nullish(),
  telefone: z.string().nullish(),
  endereco: z.object({
    logradouro: z.string(),
    numero: z.string().default(""),
    complemento: z.string().default(""),
    bairro: z.string(),
    cidade: z.string(),
    uf: z.string(),
    cep: z.string().default(""),
    referencia: z.string().default(""),
  }),
});

export function referenciaDoPedidoCw(pdvPedidoId: string) {
  return `tetteo-${pdvPedidoId}`;
}

/** Etapa do PDV → marco do Tetteo. Agendado e desconhecido não geram ação. */
export function marcoDaEtapaPdvCw(etapa: string): MarcoTetteo | null {
  switch (etapa) {
    case "COZINHA":
      return "ACEITO";
    case "AGUARDANDO_COLETA":
      return "PRONTO";
    case "SAIU_ENTREGA":
      return "DESPACHADO";
    case "ENTREGUE":
      return "ENTREGUE";
    case "CANCELADO":
      return "CANCELADO";
    default:
      return null;
  }
}

export type PagamentosMapeados = ReadonlyMap<string, number>;

export async function pedidoDoPdvCw(
  tx: Prisma.TransactionClient,
  escopo: { organizacaoId: string; unidadeId: string },
  pdvPedidoId: string,
  pagamentos: PagamentosMapeados,
): Promise<PedidoParaEnviarCw & { vendaId: string }> {
  const pedido = await tx.pdvPedido.findFirst({
    where: { id: pdvPedidoId, ...escopo },
    select: {
      id: true,
      numero: true,
      status: true,
      vendaId: true,
      agendadoPara: true,
    },
  });
  if (!pedido?.vendaId)
    throw new ErroCw(
      "envio",
      "Só pedidos criados no Tetteo podem ser enviados à Cardápio Web.",
    );
  if (pedido.agendadoPara || pedido.status === "AGENDADO")
    throw new ErroCw(
      "envio",
      "A Cardápio Web não aceita pedidos agendados pela API.",
    );
  if (pedido.status === "CANCELADO")
    throw new ErroCw("envio", "Pedido cancelado não é enviado.");
  const venda = await tx.pdvVenda.findFirst({
    where: { id: pedido.vendaId, ...escopo },
  });
  if (!venda) throw new ErroCw("envio", "Venda do pedido não encontrada.");
  const itens = z.array(itemVenda).safeParse(venda.itens);
  const pagos = z.array(pagamentoVenda).safeParse(venda.pagamentos);
  const entrega = venda.entrega ? entregaVenda.safeParse(venda.entrega) : null;
  if (!itens.success || !pagos.success || (entrega && !entrega.success))
    throw new ErroCw(
      "envio",
      "O registro deste pedido está em um formato que o envio não reconhece.",
    );
  if (!pagos.data.length)
    throw new ErroCw(
      "envio",
      "O pedido ainda não tem pagamento registrado. Registre o recebimento antes de enviar.",
    );
  const produtos = await tx.pdvProduto.findMany({
    where: {
      organizacaoId: escopo.organizacaoId,
      fichaId: { in: itens.data.map((i) => i.produtoId) },
    },
    select: { fichaId: true, origem: true, codigo: true },
  });
  const porFicha = new Map(produtos.map((p) => [p.fichaId, p]));
  const faltando = pagos.data
    .map((p) => p.forma)
    .filter((forma) => !pagamentos.has(forma));
  if (faltando.length)
    throw new ErroCw(
      "envio",
      `Vincule as formas de pagamento antes de enviar: ${[...new Set(faltando)].join(", ")}.`,
    );
  const dinheiro = pagos.data.filter((p) => p.forma === "DINHEIRO");
  const dados = entrega?.success ? entrega.data : null;
  const telefone = dados?.telefone?.trim();
  return {
    vendaId: venda.id,
    referencia: referenciaDoPedidoCw(pedido.id),
    numero: String(pedido.numero),
    modalidade: venda.modalidade as PedidoParaEnviarCw["modalidade"],
    criadoEm: venda.criadaEm.toISOString(),
    observacao: venda.observacao,
    cliente: telefone
      ? {
          telefone,
          nome: dados?.destinatario ?? venda.cliente ?? undefined,
        }
      : null,
    entrega:
      venda.modalidade === "ENTREGA" && dados
        ? {
            ...dados.endereco,
            // O PDV ainda não guarda coordenadas; a validação aponta a falta.
            latitude: null,
            longitude: null,
          }
        : null,
    freteCentavos: venda.freteCentavos,
    taxaCentavos: venda.taxaCentavos,
    descontoCentavos: venda.descontoCentavos,
    totalCentavos: venda.totalCentavos,
    itens: itens.data.map((item) => {
      if (item.totalCentavos % item.quantidade !== 0)
        throw new ErroCw(
          "envio",
          `O total de "${item.nome}" não divide pela quantidade; envie esse pedido manualmente.`,
        );
      const produto = porFicha.get(item.produtoId);
      const itemId = produto?.origem?.startsWith("cardapioweb:")
        ? produto.origem.slice("cardapioweb:".length)
        : undefined;
      const mesmaOrdem = item.opcoes.length === item.complementos.length;
      return {
        nome: item.nome,
        quantidade: item.quantidade,
        // O valor comercial vai inteiro no item; as opções seguem com preço
        // zero para preservar a composição (dois sabores continuam uma pizza)
        // sem recalcular média ou maior preço.
        precoUnitarioCentavos: item.totalCentavos / item.quantidade,
        totalCentavos: item.totalCentavos,
        itemId,
        codigo: produto?.codigo ?? undefined,
        observacao: item.observacao,
        opcoes: item.complementos.map((c, indice) => {
          const id = mesmaOrdem ? item.opcoes[indice] : "";
          const partes = id.startsWith("ext:") ? id.split(":") : [];
          return {
            nome: c.nome,
            quantidade: 1,
            precoUnitarioCentavos: 0,
            opcaoId: itemId && partes.length === 3 ? partes[2] : undefined,
          };
        }),
      };
    }),
    pagamentos: pagos.data.map((p) => ({
      metodoId: pagamentos.get(p.forma)!,
      valorCentavos: p.valorCentavos,
      dinheiro: p.forma === "DINHEIRO",
      ...(p.forma === "DINHEIRO" &&
      dinheiro.length === 1 &&
      venda.trocoCentavos > 0
        ? { trocoParaCentavos: p.valorCentavos + venda.trocoCentavos }
        : {}),
    })),
  };
}
