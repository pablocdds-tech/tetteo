import type { z } from "zod";
import type {
  PedidoDeAplicativo,
  ProdutoParaAplicativos,
} from "@/lib/pedido-aplicativo";
import type { ProdutoPublico } from "../online/cardapio";
import { esquemaEntregaEntrada, esquemaTelefoneEntrega } from "./entrega";

/**
 * PEDIDO DE APLICATIVO — a parte que é só conta e texto.
 *
 * Nada aqui toca no banco nem sabe de qual padrão o pedido veio. O serviço
 * `pedidos-aplicativo.ts` usa estas funções para decidir se o pedido pode virar
 * venda sem ninguém clicar.
 */

export const MOTIVO_CONTAS =
  "As contas do pedido não fecham com o total informado pelo aplicativo.";
export const MOTIVO_ENDERECO =
  "O endereço do pedido não pôde ser lido pelo PDV.";
const LIMITE_CENTAVOS = 100_000_000;

const valorValido = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isSafeInteger(v) &&
  v >= 0 &&
  v <= LIMITE_CENTAVOS;

export type ContasDoAplicativo = Pick<
  PedidoDeAplicativo,
  "itensCentavos" | "outrasTaxasCentavos" | "descontoCentavos" | "totalCentavos"
> & {
  freteCentavos: number;
  pagoCentavos: number;
  pendenteCentavos: number;
};
export type Conciliacao =
  | {
      ok: true;
      descontoCentavos: number;
      taxaCentavos: number;
      freteCentavos: number;
      /** Preço do aplicativo menos o do PDV; positivo quando o aplicativo cobra mais. */
      diferencaCentavos: number;
    }
  | { ok: false };

/**
 * Vale o total do aplicativo. O que o aplicativo cobrou a mais pelos itens
 * entra como taxa, o que cobrou a menos entra como desconto, e a conta do PDV
 * (subtotal − desconto + taxa + frete) tem de dar exatamente o total.
 */
export function conciliarPedidoDeAplicativo(
  subtotalPdvCentavos: number,
  contas: ContasDoAplicativo,
): Conciliacao {
  if (
    !valorValido(subtotalPdvCentavos) ||
    !valorValido(contas.itensCentavos) ||
    !valorValido(contas.outrasTaxasCentavos) ||
    !valorValido(contas.descontoCentavos) ||
    !valorValido(contas.totalCentavos) ||
    !valorValido(contas.freteCentavos) ||
    !valorValido(contas.pagoCentavos) ||
    !valorValido(contas.pendenteCentavos)
  )
    return { ok: false };
  const diferencaCentavos = contas.itensCentavos - subtotalPdvCentavos;
  const taxaCentavos =
    contas.outrasTaxasCentavos + Math.max(0, diferencaCentavos);
  const descontoCentavos =
    contas.descontoCentavos + Math.max(0, -diferencaCentavos);
  if (
    contas.totalCentavos <= 0 ||
    descontoCentavos > subtotalPdvCentavos ||
    !valorValido(taxaCentavos) ||
    !valorValido(descontoCentavos) ||
    subtotalPdvCentavos -
      descontoCentavos +
      taxaCentavos +
      contas.freteCentavos !==
      contas.totalCentavos ||
    contas.pagoCentavos + contas.pendenteCentavos !== contas.totalCentavos
  )
    return { ok: false };
  return {
    ok: true,
    descontoCentavos,
    taxaCentavos,
    freteCentavos: contas.freteCentavos,
    diferencaCentavos,
  };
}

type PagamentoDaVenda =
  | {
      pagamentoPendente: false;
      pagamentos: [
        { forma: "PIX" | "CREDITO" | "DEBITO"; valorCentavos: number },
      ];
    }
  | { pagamentoPendente: true; pagamentos: [] };
/**
 * Tudo pago no aplicativo: venda concluída, e nunca em dinheiro — o dinheiro
 * não entrou na gaveta. Faltando qualquer centavo, a venda fica pendente.
 */
export function pagamentoDaVenda(
  pagamento: Pick<
    PedidoDeAplicativo["pagamento"],
    "pendenteCentavos" | "forma"
  >,
  totalCentavos: number,
): PagamentoDaVenda {
  if (pagamento.pendenteCentavos !== 0)
    return { pagamentoPendente: true, pagamentos: [] };
  return {
    pagamentoPendente: false,
    pagamentos: [
      {
        forma: pagamento.forma === "DINHEIRO" ? "PIX" : pagamento.forma,
        valorCentavos: totalCentavos,
      },
    ],
  };
}

const reais = (centavos: number) =>
  (centavos / 100)
    .toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    .replace(/\s/g, " ");
const limpo = (texto: string, limite: number) =>
  texto.replace(/\s+/g, " ").trim().slice(0, limite);

/** O que a cozinha e o caixa leem na venda. Cabe em 500 caracteres. */
export function observacaoDoPedidoDeAplicativo(
  pedido: Pick<
    PedidoDeAplicativo,
    "origem" | "numeroOrigem" | "modalidade" | "pagamento" | "observacao"
  >,
  diferencaCentavos: number,
): string {
  const { pagamento } = pedido;
  const descricao = limpo(pagamento.descricao, 60);
  const entre = descricao ? ` (${descricao})` : "";
  const onde = pedido.modalidade === "ENTREGA" ? "entrega" : "retirada";
  const troco =
    pagamento.trocoParaCentavos && pagamento.trocoParaCentavos > 0
      ? `, troco para ${reais(pagamento.trocoParaCentavos)}`
      : "";
  const cobranca =
    pagamento.pendenteCentavos === 0
      ? `Pago no aplicativo${entre}.`
      : pagamento.pagoCentavos > 0
        ? `Já pago no aplicativo: ${reais(pagamento.pagoCentavos)}. Cobrar na ${onde}: ${reais(pagamento.pendenteCentavos)}${troco}.`
        : `Cobrar na ${onde}: ${reais(pagamento.pendenteCentavos)}${entre}${troco}.`;
  return [
    `${limpo(pedido.origem, 60) || "Aplicativo"} nº ${limpo(pedido.numeroOrigem, 40) || "?"}. Aceito automaticamente.`,
    cobranca,
    diferencaCentavos !== 0
      ? `Preço do aplicativo difere do PDV em ${reais(Math.abs(diferencaCentavos))}.`
      : "",
    limpo(pedido.observacao, 500),
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 500)
    .trim();
}

export const observacaoDoItem = (texto: string) => limpo(texto, 140);

type EntregaDaVenda = z.input<typeof esquemaEntregaEntrada>;
/**
 * A entrega no formato que a venda aceita, ou nulo quando o endereço não serve.
 * Telefone ilegível não impede a entrega: vai em branco. Nome curto demais vira
 * "Cliente do aplicativo".
 */
export function entregaDaVenda(
  pedido: Pick<PedidoDeAplicativo, "origem" | "cliente" | "entrega">,
): EntregaDaVenda | null {
  if (!pedido.entrega) return null;
  const { endereco } = pedido.entrega;
  const nome = limpo(pedido.cliente.nome, 160);
  const telefone = esquemaTelefoneEntrega.safeParse(pedido.cliente.telefone);
  const cep = String(endereco.cep ?? "").replace(/\D/g, "");
  const prazo = Math.round(pedido.entrega.prazoMinutos);
  const entrada = {
    destinatario: nome.length >= 2 ? nome : "Cliente do aplicativo",
    telefone: telefone.success ? telefone.data : "",
    endereco: {
      logradouro: endereco.logradouro,
      numero: String(endereco.numero ?? "").trim() || "S/N",
      complemento: limpo(String(endereco.complemento ?? ""), 150),
      bairro: endereco.bairro,
      cidade: endereco.cidade,
      uf: endereco.uf,
      // CEP torto não é motivo para segurar o pedido: o endereço já basta.
      cep: cep.length === 8 ? cep : "",
      referencia: limpo(String(endereco.referencia ?? ""), 300),
    },
    freteCentavos: pedido.entrega.freteCentavos,
    prazoMinutos: Number.isFinite(prazo)
      ? Math.min(1440, Math.max(1, prazo))
      : 1,
    motivoFreteManual: `Taxa do aplicativo ${limpo(pedido.origem, 60) || "de pedidos"}`,
  };
  return esquemaEntregaEntrada.safeParse(entrada).success ? entrada : null;
}

/** O produto do cardápio próprio, sem o que só a página do cliente usa. */
export function produtoParaAplicativos(
  p: ProdutoPublico,
): ProdutoParaAplicativos {
  return {
    id: p.id,
    nome: p.nome,
    descricao: p.descricao,
    foto: p.foto,
    baseCentavos: p.baseCentavos,
    emFalta: p.emFalta,
    grupos: p.grupos.map((g) => ({
      id: g.id,
      nome: g.nome,
      minimo: g.minimo,
      maximo: g.maximo,
      calculo: g.calculo,
      opcoes: g.opcoes.map((o) => ({
        id: o.id,
        nome: o.nome,
        precoCentavos: o.precoCentavos,
        descricao: o.descricao,
        foto: o.foto,
        emFalta: o.emFalta,
      })),
    })),
  };
}

/** A data mais recente entre as que existem; sem nenhuma, a de agora. */
export function maisRecente(
  datas: (Date | null | undefined)[],
  agora: Date,
): Date {
  const validas = datas.filter(
    (d): d is Date => d instanceof Date && Number.isFinite(d.getTime()),
  );
  return validas.length
    ? new Date(Math.max(...validas.map((d) => d.getTime())))
    : agora;
}
