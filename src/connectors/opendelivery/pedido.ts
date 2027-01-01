import type {
  FormaDoAplicativo,
  PedidoDeAplicativo,
} from "@/lib/pedido-aplicativo";
import { UFS } from "./loja";
import type { PedidoOd } from "./schemas";

/**
 * DO PEDIDO DO PADRÃO PARA O PEDIDO NEUTRO DO PDV.
 *
 * Função pura. Quando o pedido não cabe no PDV (mesa, adicional repetido, item
 * por peso, estado desconhecido) devolve o motivo, que a equipe lê no painel —
 * por isso o motivo nunca leva dado do cliente.
 */

/** O que o painel mostra sem abrir o detalhe. Sem nome, telefone ou endereço. */
export type ResumoPedidoOd = {
  displayId: string;
  modalidade: "ENTREGA" | "RETIRADA" | "MESA";
  itens: { nome: string; quantidade: number; opcoes: string[] }[];
  itensCentavos: number;
  taxasCentavos: number;
  descontoCentavos: number;
  totalCentavos: number;
  pagamento: {
    pagoCentavos: number;
    pendenteCentavos: number;
    descricao: string;
  };
  agendadoPara: string | null;
  /** O aplicativo pediu o aviso de "entregue". */
  enviarEntregue: boolean;
};
export type ResultadoNormalizacaoOd =
  | { ok: true; pedido: PedidoDeAplicativo; resumo: ResumoPedidoOd }
  | { ok: false; motivo: string };

const ESTADOS: Record<string, (typeof UFS)[number]> = {
  acre: "AC",
  alagoas: "AL",
  amapa: "AP",
  amazonas: "AM",
  bahia: "BA",
  ceara: "CE",
  "distrito federal": "DF",
  "espirito santo": "ES",
  goias: "GO",
  maranhao: "MA",
  "mato grosso": "MT",
  "mato grosso do sul": "MS",
  "minas gerais": "MG",
  para: "PA",
  paraiba: "PB",
  parana: "PR",
  pernambuco: "PE",
  piaui: "PI",
  "rio de janeiro": "RJ",
  "rio grande do norte": "RN",
  "rio grande do sul": "RS",
  rondonia: "RO",
  roraima: "RR",
  "santa catarina": "SC",
  "sao paulo": "SP",
  sergipe: "SE",
  tocantins: "TO",
};
const METODOS: Record<string, string> = {
  CREDIT: "Crédito",
  DEBIT: "Débito",
  CREDIT_DEBIT: "Cartão",
  MEAL_VOUCHER: "Vale-refeição",
  FOOD_VOUCHER: "Vale-alimentação",
  DIGITAL_WALLET: "Carteira digital",
  PIX: "Pix",
  CASH: "Dinheiro",
  COUPON: "Cupom",
  REDEEM: "Resgate",
  PREPAID_REDEEM: "Resgate pré-pago",
  OTHER: "Outra forma",
};

/** Sigla do estado a partir de "SP", "BR-SP" ou "São Paulo"; nulo se não der. */
export function ufOd(estado: string): string | null {
  const limpo = estado
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/^br[-\s]+/, "");
  const sigla = limpo.toUpperCase();
  if ((UFS as readonly string[]).includes(sigla)) return sigla;
  return ESTADOS[limpo.replace(/\s+/g, " ")] ?? null;
}
/** Reais em centavos inteiros; nulo quando há mais de duas casas. */
export function centavosOd(valor: number): number | null {
  const vezes = valor * 100;
  const inteiro = Math.round(vezes);
  return Math.abs(vezes - inteiro) < 1e-6 ? inteiro : null;
}
const aproximado = (valor: number) => Math.round(valor * 100);
const dinheiro = (centavos: number) =>
  `R$ ${(centavos / 100).toFixed(2).replace(".", ",")}`;
const limpar = (texto: string | null | undefined) =>
  (texto ?? "").replace(/\s+/g, " ").trim();

function descreverPagamento(order: PedidoOd) {
  return order.payments.methods
    .map(
      (m) =>
        `${METODOS[m.method] ?? "Outra forma"} ${dinheiro(aproximado(m.value))} (${m.type === "PREPAID" ? "pago no aplicativo" : "a receber"})`,
    )
    .join("; ")
    .slice(0, 200);
}
function agendamento(order: PedidoOd, fuso: string) {
  if (order.orderTiming !== "SCHEDULED" || !order.schedule) return null;
  const inicio = new Date(order.schedule.scheduledDateTimeStart);
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: fuso,
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(inicio);
  } catch {
    return inicio.toISOString();
  }
}

/** Sempre dá certo: serve também para o pedido que a equipe vai ter de olhar. */
export function resumirPedidoOd(
  order: PedidoOd,
  fusoHorario = "America/Sao_Paulo",
): ResumoPedidoOd {
  return {
    displayId: order.displayId.slice(0, 60),
    modalidade:
      order.type === "DELIVERY"
        ? "ENTREGA"
        : order.type === "TAKEOUT"
          ? "RETIRADA"
          : "MESA",
    itens: order.items.slice(0, 100).map((item) => ({
      nome: limpar(item.name).slice(0, 150),
      quantidade: item.quantity,
      opcoes: (item.options ?? [])
        .slice(0, 50)
        .map(
          (o) =>
            `${o.quantity === 1 ? "" : `${o.quantity}x `}${limpar(o.name).slice(0, 150)}`,
        ),
    })),
    itensCentavos: aproximado(order.total.itemsPrice.value),
    taxasCentavos: aproximado(order.total.otherFees.value),
    descontoCentavos: aproximado(order.total.discount.value),
    totalCentavos: aproximado(order.total.orderAmount.value),
    pagamento: {
      pagoCentavos: aproximado(order.payments.prepaid),
      pendenteCentavos: aproximado(order.payments.pending),
      descricao: descreverPagamento(order),
    },
    agendadoPara: agendamento(order, fusoHorario),
    enviarEntregue: order.sendDelivered === true,
  };
}

export function normalizarPedidoOd(
  order: PedidoOd,
  opcoes: {
    /** Nome do aplicativo, como a equipe cadastrou a conexão. */
    origem: string;
    /** Chave idempotente da venda (`chaveDaVenda`). */
    chave: string;
    agora?: Date;
    fusoHorario?: string;
  },
): ResultadoNormalizacaoOd {
  const recusar = (motivo: string) => ({ ok: false as const, motivo });
  const agora = opcoes.agora ?? new Date();
  const fuso = opcoes.fusoHorario ?? "America/Sao_Paulo";
  if (order.type === "INDOOR")
    return recusar("Pedido para consumo no local não entra pelo aplicativo.");

  const { total } = order;
  if (
    [total.itemsPrice, total.otherFees, total.discount, total.orderAmount].some(
      (p) => p.currency !== "BRL",
    )
  )
    return recusar("O pedido não está em reais.");
  const itensCentavos = centavosOd(total.itemsPrice.value);
  const taxasCentavos = centavosOd(total.otherFees.value);
  const descontoCentavos = centavosOd(total.discount.value);
  const totalCentavos = centavosOd(total.orderAmount.value);
  const pagoCentavos = centavosOd(order.payments.prepaid);
  const pendenteCentavos = centavosOd(order.payments.pending);
  if (
    itensCentavos === null ||
    taxasCentavos === null ||
    descontoCentavos === null ||
    totalCentavos === null ||
    pagoCentavos === null ||
    pendenteCentavos === null
  )
    return recusar("O pedido traz um valor com fração de centavo.");

  const itens: PedidoDeAplicativo["itens"] = [];
  for (const item of order.items) {
    const produtoId = limpar(item.externalCode);
    if (!produtoId || produtoId.length > 100)
      return recusar(
        "O pedido traz um item sem o código do cardápio do Tetteo.",
      );
    if (item.unit && item.unit !== "UN")
      return recusar(
        "O pedido traz um item vendido por peso ou volume, que o PDV não registra.",
      );
    if (!Number.isInteger(item.quantity) || item.quantity < 1)
      return recusar(
        "O pedido traz um item com quantidade fracionada, que o PDV não registra.",
      );
    if (item.quantity > 999)
      return recusar("O pedido traz um item com quantidade acima do limite.");
    const opcoesDoItem: string[] = [];
    for (const opcao of item.options ?? []) {
      const opcaoId = limpar(opcao.externalCode);
      if (!opcaoId || opcaoId.length > 100)
        return recusar(
          "O pedido traz um adicional sem o código do cardápio do Tetteo.",
        );
      if (opcao.quantity !== 1)
        return recusar(
          "O pedido traz um adicional repetido, que o PDV não registra.",
        );
      opcoesDoItem.push(opcaoId);
    }
    itens.push({
      produtoId,
      quantidade: item.quantity,
      opcoes: opcoesDoItem,
      observacao: limpar(item.specialInstructions).slice(0, 140),
    });
  }

  // Frete é o que veio como DELIVERY_FEE; o resto das taxas é "outras".
  let freteCentavos = 0;
  for (const taxa of order.otherFees ?? []) {
    if (taxa.type !== "DELIVERY_FEE") continue;
    const valor = centavosOd(taxa.price.value);
    if (valor === null)
      return recusar("O pedido traz um valor com fração de centavo.");
    freteCentavos += valor;
  }
  let entrega: PedidoDeAplicativo["entrega"];
  const porContaDoAplicativo = order.delivery?.deliveredBy === "MARKETPLACE";
  if (order.type === "DELIVERY") {
    const destino = order.delivery?.deliveryAddress;
    if (!destino) return recusar("O pedido de entrega veio sem endereço.");
    const uf = ufOd(destino.state);
    if (!uf)
      return recusar("O pedido traz um estado que o Tetteo não reconheceu.");
    if (freteCentavos > taxasCentavos)
      return recusar("As taxas do pedido não fecham com o total informado.");
    const previsto = Date.parse(
      order.delivery?.estimatedDeliveryDateTime ?? "",
    );
    const minutos = Math.ceil((previsto - agora.getTime()) / 60_000);
    entrega = {
      endereco: {
        logradouro: limpar(destino.street).slice(0, 200),
        numero: limpar(destino.number).slice(0, 20),
        complemento: limpar(destino.complement).slice(0, 100),
        bairro: limpar(destino.district).slice(0, 100),
        cidade: limpar(destino.city).slice(0, 100),
        uf,
        cep: destino.postalCode.replace(/\D/g, "").slice(0, 8),
        referencia: limpar(destino.reference).slice(0, 200),
      },
      freteCentavos,
      prazoMinutos: Number.isFinite(minutos)
        ? Math.min(1440, Math.max(1, minutos))
        : 60,
    };
  } else freteCentavos = 0;

  const metodos = order.payments.methods;
  const dominante = metodos.reduce<(typeof metodos)[number] | null>(
    (maior, m) => (!maior || m.value > maior.value ? m : maior),
    null,
  );
  const forma: FormaDoAplicativo =
    dominante?.method === "CREDIT" || dominante?.method === "CREDIT_DEBIT"
      ? "CREDITO"
      : dominante?.method === "DEBIT"
        ? "DEBITO"
        : dominante?.method === "CASH"
          ? "DINHEIRO"
          : "PIX";
  const troco = metodos.find(
    (m) =>
      m.method === "CASH" && m.type === "PENDING" && (m.changeFor ?? 0) > 0,
  );
  const trocoParaCentavos = troco ? centavosOd(troco.changeFor ?? 0) : null;
  if (troco && trocoParaCentavos === null)
    return recusar("O pedido traz um valor com fração de centavo.");

  const agendadoPara = agendamento(order, fuso);
  const origem = limpar(opcoes.origem).slice(0, 80);
  const observacao = [
    `${origem} #${order.displayId.slice(0, 60)}`,
    agendadoPara ? `Agendado para ${agendadoPara}` : "",
    porContaDoAplicativo
      ? order.type === "DELIVERY"
        ? "Entrega por conta do aplicativo: o entregador do aplicativo retira na loja"
        : "Retirada"
      : "",
    limpar(order.extraInfo),
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 500);

  return {
    ok: true,
    pedido: {
      chave: opcoes.chave,
      origem,
      numeroOrigem: order.displayId.slice(0, 60),
      modalidade: order.type === "DELIVERY" ? "ENTREGA" : "RETIRADA",
      cliente: {
        nome: limpar(order.customer?.name).slice(0, 120) || `Cliente ${origem}`,
        telefone: (order.customer?.phone?.number ?? "")
          .replace(/\D/g, "")
          .slice(0, 20),
      },
      ...(entrega ? { entrega } : {}),
      itens,
      itensCentavos,
      outrasTaxasCentavos: taxasCentavos - freteCentavos,
      descontoCentavos,
      totalCentavos,
      pagamento: {
        pagoCentavos,
        pendenteCentavos,
        forma,
        descricao: descreverPagamento(order),
        trocoParaCentavos,
      },
      observacao,
    },
    resumo: resumirPedidoOd(order, fuso),
  };
}
