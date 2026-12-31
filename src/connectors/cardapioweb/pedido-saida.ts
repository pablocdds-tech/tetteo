/**
 * Monta o corpo de `POST /api/partner/v1/orders` a partir do contrato interno.
 *
 * O restante do Tetteo só conhece `PedidoParaEnviarCw` (centavos inteiros,
 * vocabulário do Tetteo). Todas as regras do contrato oficial são conferidas
 * aqui, antes de qualquer chamada: um pedido que não fecha a conta não sai.
 */
export type OpcaoParaEnviarCw = {
  nome: string;
  quantidade: number;
  precoUnitarioCentavos: number;
  opcaoId?: string;
  codigo?: string;
};
export type ItemParaEnviarCw = {
  nome: string;
  quantidade: number;
  /** Preço unitário sem as opções. */
  precoUnitarioCentavos: number;
  totalCentavos: number;
  itemId?: string;
  codigo?: string;
  observacao?: string;
  opcoes: OpcaoParaEnviarCw[];
};
export type PedidoParaEnviarCw = {
  /** Identificador estável do pedido no Tetteo; o mesmo em toda tentativa. */
  referencia: string;
  numero: string;
  modalidade: "ENTREGA" | "RETIRADA" | "BALCAO";
  criadoEm: string;
  observacao?: string;
  cliente: {
    nome?: string;
    telefone: string;
    email?: string;
    documento?: string;
  } | null;
  entrega: {
    uf: string;
    cidade: string;
    bairro: string;
    logradouro: string;
    numero?: string;
    complemento?: string;
    referencia?: string;
    cep: string;
    latitude: number | null;
    longitude: number | null;
  } | null;
  freteCentavos: number;
  taxaCentavos: number;
  descontoCentavos: number;
  totalCentavos: number;
  itens: ItemParaEnviarCw[];
  pagamentos: {
    metodoId: number;
    bandeiraId?: number;
    valorCentavos: number;
    dinheiro: boolean;
    trocoParaCentavos?: number;
  }[];
};

const TIPOS = {
  ENTREGA: "delivery",
  RETIRADA: "takeout",
  BALCAO: "onsite",
} as const;
const inteiro = (v: number) => Number.isSafeInteger(v) && v >= 0;
/** Centavos inteiros viram reais com no máximo duas casas, sem soma em ponto flutuante. */
export const reaisCw = (centavos: number) => centavos / 100;
const digitos = (v: string) => v.replace(/\D/g, "");
const limpo = (v: string | undefined, max: number) => {
  const t = v?.trim().slice(0, max);
  return t ? t : undefined;
};

/** Telefone nacional com DDD: exatamente 11 dígitos, sem o 55. */
export function telefoneCw(valor: string) {
  let numero = digitos(valor);
  if (numero.length === 13 && numero.startsWith("55")) numero = numero.slice(2);
  return numero.length === 11 ? numero : null;
}

export type CorpoPedidoCw = ReturnType<typeof corpo>;
function corpo(p: PedidoParaEnviarCw, telefone: string | null) {
  const entrega = p.modalidade === "ENTREGA" ? p.entrega : null;
  return {
    order_id: p.referencia,
    display_id: p.numero,
    created_at: p.criadoEm,
    ...(limpo(p.observacao, 1000)
      ? { observation: limpo(p.observacao, 1000) }
      : {}),
    order_type: TIPOS[p.modalidade],
    ...(p.cliente && telefone
      ? {
          customer: {
            phone: telefone,
            ...(limpo(p.cliente.nome, 200)
              ? { name: limpo(p.cliente.nome, 200) }
              : {}),
            ...(limpo(p.cliente.email, 200)
              ? { email: limpo(p.cliente.email, 200) }
              : {}),
            ...(p.cliente.documento
              ? { document_number: digitos(p.cliente.documento) }
              : {}),
          },
        }
      : {}),
    totals: {
      order_amount: reaisCw(p.totalCentavos),
      delivery_fee: reaisCw(p.freteCentavos),
      additional_fee: reaisCw(p.taxaCentavos),
      discounts: reaisCw(p.descontoCentavos),
    },
    ...(entrega
      ? {
          delivery_address: {
            state: entrega.uf.trim().toUpperCase(),
            city: entrega.cidade.trim(),
            neighborhood: entrega.bairro.trim(),
            street: entrega.logradouro.trim(),
            ...(limpo(entrega.numero, 50)
              ? { number: limpo(entrega.numero, 50) }
              : {}),
            ...(limpo(entrega.complemento, 200)
              ? { complement: limpo(entrega.complemento, 200) }
              : {}),
            ...(limpo(entrega.referencia, 500)
              ? { reference: limpo(entrega.referencia, 500) }
              : {}),
            postal_code: digitos(entrega.cep),
            coordinates: {
              latitude: entrega.latitude as number,
              longitude: entrega.longitude as number,
            },
          },
        }
      : {}),
    items: p.itens.map((i) => ({
      ...(i.itemId ? { item_id: i.itemId } : {}),
      ...(i.codigo ? { external_code: i.codigo } : {}),
      name: i.nome.trim().slice(0, 300),
      quantity: i.quantidade,
      unit_price: reaisCw(i.precoUnitarioCentavos),
      total_price: reaisCw(i.totalCentavos),
      ...(limpo(i.observacao, 1000)
        ? { observation: limpo(i.observacao, 1000) }
        : {}),
      ...(i.opcoes.length
        ? {
            options: i.opcoes.map((o) => ({
              ...(o.opcaoId ? { option_id: o.opcaoId } : {}),
              ...(o.codigo ? { external_code: o.codigo } : {}),
              name: o.nome.trim().slice(0, 300),
              quantity: o.quantidade,
              unit_price: reaisCw(o.precoUnitarioCentavos),
            })),
          }
        : {}),
    })),
    payments: p.pagamentos.map((pg) => ({
      total: reaisCw(pg.valorCentavos),
      payment_method_id: pg.metodoId,
      ...(pg.bandeiraId ? { brand_id: pg.bandeiraId } : {}),
      ...(pg.trocoParaCentavos != null
        ? { change_for: reaisCw(pg.trocoParaCentavos) }
        : {}),
    })),
  };
}

export function montarPedidoCw(
  p: PedidoParaEnviarCw,
  agora = new Date(),
): { ok: true; corpo: CorpoPedidoCw } | { ok: false; erros: string[] } {
  const erros: string[] = [];
  if (!p.referencia || p.referencia.length > 100)
    erros.push("O pedido não tem uma referência estável para envio.");
  if (!p.numero) erros.push("O pedido não tem número de exibição.");
  const criado = Date.parse(p.criadoEm);
  if (Number.isNaN(criado)) erros.push("A data de criação é inválida.");
  else if (criado > agora.getTime() + 60_000)
    erros.push("A data de criação não pode estar no futuro.");
  for (const [nome, valor] of [
    ["total", p.totalCentavos],
    ["frete", p.freteCentavos],
    ["taxa", p.taxaCentavos],
    ["desconto", p.descontoCentavos],
  ] as const)
    if (!inteiro(valor)) erros.push(`O valor de ${nome} é inválido.`);

  const entrega = p.modalidade === "ENTREGA";
  let telefone: string | null = null;
  if (p.cliente) {
    telefone = telefoneCw(p.cliente.telefone);
    if (!telefone)
      erros.push("O telefone do cliente precisa ter DDD e 11 dígitos.");
    const documento = p.cliente.documento && digitos(p.cliente.documento);
    if (documento && documento.length !== 11 && documento.length !== 14)
      erros.push("O documento do cliente precisa ter 11 ou 14 dígitos.");
  } else if (entrega)
    erros.push("Pedido de entrega precisa do telefone do cliente.");
  if (entrega) {
    const e = p.entrega;
    if (!e) erros.push("Pedido de entrega precisa do endereço.");
    else {
      if (!/^[A-Za-z]{2}$/.test(e.uf.trim()))
        erros.push("A UF do endereço é inválida.");
      for (const [nome, valor] of [
        ["cidade", e.cidade],
        ["bairro", e.bairro],
        ["logradouro", e.logradouro],
      ] as const)
        if (!valor.trim()) erros.push(`O endereço está sem ${nome}.`);
      if (digitos(e.cep).length !== 8)
        erros.push("O CEP precisa ter 8 dígitos.");
      if (
        e.latitude == null ||
        e.longitude == null ||
        !Number.isFinite(e.latitude) ||
        !Number.isFinite(e.longitude) ||
        Math.abs(e.latitude) > 90 ||
        Math.abs(e.longitude) > 180
      )
        erros.push(
          "A Cardápio Web exige as coordenadas do endereço de entrega.",
        );
    }
  } else if (p.freteCentavos !== 0)
    erros.push("Só pedido de entrega pode ter taxa de entrega.");

  if (p.itens.length < 1 || p.itens.length > 50)
    erros.push("O pedido precisa ter de 1 a 50 itens.");
  let somaItens = 0;
  p.itens.forEach((item, indice) => {
    const rotulo = `Item ${indice + 1} (${item.nome || "sem nome"})`;
    if (!item.nome.trim()) erros.push(`${rotulo}: falta o nome.`);
    if (!Number.isSafeInteger(item.quantidade) || item.quantidade < 1)
      erros.push(`${rotulo}: a quantidade precisa ser inteira.`);
    if (!inteiro(item.precoUnitarioCentavos) || !inteiro(item.totalCentavos))
      erros.push(`${rotulo}: valor inválido.`);
    if (item.opcoes.length > 20)
      erros.push(`${rotulo}: no máximo 20 opções por item.`);
    let somaOpcoes = 0;
    for (const opcao of item.opcoes) {
      if (
        !opcao.nome.trim() ||
        !Number.isSafeInteger(opcao.quantidade) ||
        opcao.quantidade < 1 ||
        !inteiro(opcao.precoUnitarioCentavos)
      )
        erros.push(`${rotulo}: opção inválida.`);
      somaOpcoes += opcao.quantidade * opcao.precoUnitarioCentavos;
    }
    // Regra oficial: (unit_price + soma das opções por unidade) × quantidade.
    if (
      (item.precoUnitarioCentavos + somaOpcoes) * item.quantidade !==
      item.totalCentavos
    )
      erros.push(
        `${rotulo}: o total não fecha com preço, opções e quantidade.`,
      );
    somaItens += item.totalCentavos;
  });
  // Regra oficial: itens + entrega + taxas adicionais − descontos.
  if (
    somaItens + p.freteCentavos + p.taxaCentavos - p.descontoCentavos !==
    p.totalCentavos
  )
    erros.push("O total do pedido não fecha com itens, taxas e descontos.");

  if (p.pagamentos.length < 1 || p.pagamentos.length > 5)
    erros.push("O pedido precisa ter de 1 a 5 pagamentos.");
  let somaPagamentos = 0;
  p.pagamentos.forEach((pg, indice) => {
    const rotulo = `Pagamento ${indice + 1}`;
    if (!Number.isSafeInteger(pg.metodoId) || pg.metodoId < 1)
      erros.push(`${rotulo}: forma de pagamento sem vínculo.`);
    if (!Number.isSafeInteger(pg.valorCentavos) || pg.valorCentavos < 1)
      erros.push(`${rotulo}: valor inválido.`);
    if (pg.trocoParaCentavos != null) {
      if (!pg.dinheiro) erros.push(`${rotulo}: troco só existe para dinheiro.`);
      else if (
        !Number.isSafeInteger(pg.trocoParaCentavos) ||
        pg.trocoParaCentavos <= pg.valorCentavos
      )
        erros.push(`${rotulo}: o troco precisa ser maior que o valor pago.`);
    }
    somaPagamentos += pg.valorCentavos;
  });
  if (somaPagamentos !== p.totalCentavos)
    erros.push("A soma dos pagamentos precisa ser igual ao total do pedido.");

  return erros.length
    ? { ok: false, erros }
    : { ok: true, corpo: corpo(p, telefone) };
}
