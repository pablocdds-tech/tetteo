import type { DetalhePedidoCw } from "./schemas";
import { statusConhecidoCw } from "./status";

/**
 * Resumo gerencial de um pedido, para relatórios, conferência e de-para.
 *
 * Separa a origem comercial (onde o cliente comprou) do provedor que trouxe o
 * dado (sempre a Cardápio Web). Não leva nome, telefone, documento, endereço
 * nem dados de cartão: esses ficam só na projeção operacional do PDV.
 */
const MARKETPLACES = new Set(["ifood", "food99", "keeta", "aiqfome"]);

export type GerencialCw = ReturnType<typeof resumoGerencialCw>;

export function resumoGerencialCw(p: DetalhePedidoCw) {
  const ativos = p.items.filter((i) => i.status !== "canceled");
  const itensCentavos = ativos.reduce((soma, i) => soma + i.total_price, 0);
  const descontos = p.discounts.map((d) => ({
    tipo: d.kind ?? "discount",
    categoria: d.category ?? "other",
    pagoPor: d.sponsorship ?? null,
    centavos: d.total,
    cupom: d.coupon_code ?? null,
  }));
  const marketplace =
    MARKETPLACES.has(p.sales_channel) || Boolean(p.external_order_id);
  return {
    versao: 1 as const,
    provedor: "CARDAPIO_WEB" as const,
    /** Onde a venda nasceu. Marketplace também aparece na Saipos e no próprio canal. */
    origemComercial: marketplace
      ? p.sales_channel === "integration"
        ? "INTEGRACAO"
        : p.sales_channel.toUpperCase()
      : p.sales_channel === "integration"
        ? "INTEGRACAO"
        : "CARDAPIO_WEB",
    canal: p.sales_channel,
    marketplace,
    pedidoNoCanal: p.external_order_id ?? null,
    entreguePor: p.delivered_by ?? null,
    statusConhecido: statusConhecidoCw(p.status),
    agendado:
      p.order_timing === "scheduled" || Boolean(p.schedule) ? true : false,
    mesa: p.table_number
      ? { numero: p.table_number, tipo: p.table_type ?? null }
      : null,
    entregadorId: p.driver_id ?? null,
    totais: {
      itensCentavos,
      freteCentavos: p.delivery_fee,
      taxaAdicionalCentavos: p.additional_fee ?? 0,
      taxaServicoCentavos: p.service_fee ?? 0,
      descontosCentavos: descontos.reduce((s, d) => s + d.centavos, 0),
      totalCentavos: p.total,
    },
    descontos,
    pagamentos: p.payments.map((pg) => ({
      meio: pg.payment_method,
      tipo: pg.payment_type,
      situacao: pg.status,
      centavos: pg.total,
      taxaCentavos: pg.payment_fee ?? 0,
      bandeira: pg.card_brand ?? null,
      trocoParaCentavos: pg.change_for ?? null,
    })),
    /** Itens sem vínculo com o catálogo precisam de de-para manual. */
    itensSemVinculo: ativos.filter((i) => i.item_id == null).length,
    itens: ativos.map((i) => ({
      itemId: i.item_id ?? null,
      codigo: i.external_code ?? null,
      nome: i.name,
      combo: i.kind === "combo",
      quantidade: i.quantity,
      unitarioCentavos: i.unit_price,
      totalCentavos: i.total_price,
      // A composição é preservada como veio: uma pizza de dois sabores
      // continua sendo um item com duas opções, nunca duas pizzas.
      opcoes: i.options.map((o) => ({
        opcaoId: o.option_id ?? null,
        codigo: o.external_code ?? null,
        grupoId: o.option_group_id ?? null,
        grupo: o.option_group_name ?? null,
        nome: o.name,
        quantidade: o.quantity,
        unitarioCentavos: o.unit_price ?? 0,
        /** Quantas opções foram escolhidas no grupo: base da fração de cada sabor. */
        escolhidasNoGrupo: o.option_group_total_selected_options ?? null,
      })),
    })),
  };
}

/**
 * Fração de cada opção dentro do seu grupo (meia pizza = 0,5), para a ficha
 * técnica. Só quando o fornecedor informa o total escolhido no grupo; sem
 * essa informação devolve `null` e o item segue para de-para manual.
 */
export function fracaoDaOpcaoCw(opcao: {
  quantidade: number;
  escolhidasNoGrupo: number | null;
}) {
  if (!opcao.escolhidasNoGrupo || opcao.escolhidasNoGrupo <= 0) return null;
  return opcao.quantidade / opcao.escolhidasNoGrupo;
}
