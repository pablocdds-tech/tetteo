import { SaiposError } from "./client";
import type { SaiposCompleteSale, SaiposFinancialEntry } from "./client";
import { diaDeslocado } from "./tempo";

/**
 * LEITURA DOS BLOCOS OPCIONAIS DA VENDA.
 *
 * A documentação e a API real já divergiram (o total vem fora de `totals`, por
 * exemplo). Por isso cada bloco é lido sozinho, com três respostas possíveis:
 *
 *   ausente ou null   → null: a Saipos não informou. Nunca vira zero.
 *   reconhecido       → valor.
 *   irreconhecível    → null, e o nome do bloco entra em `blocosRecusados`,
 *                       que a tela mostra. A venda e o total continuam válidos.
 */
type Objeto = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Objeto =>
  typeof v === "object" && v !== null && !Array.isArray(v);

class Leitor {
  readonly recusados = new Set<string>();
  objeto(nome: string, valor: unknown): Objeto {
    if (valor === null || valor === undefined) return {};
    if (ehObjeto(valor)) return valor;
    this.recusados.add(nome);
    return {};
  }
  lista(nome: string, valor: unknown): Objeto[] | null {
    if (valor === null || valor === undefined) return null;
    if (Array.isArray(valor) && valor.every(ehObjeto)) return valor;
    this.recusados.add(nome);
    return null;
  }
  centavos(nome: string, valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === "") return null;
    const numero =
      typeof valor === "string" && /^-?\d+(\.\d+)?$/.test(valor.trim())
        ? Number(valor)
        : valor;
    if (typeof numero === "number" && Number.isFinite(numero)) {
      const centavos = Math.round(numero * 100);
      if (Math.abs(centavos) <= 2147483647) return centavos;
    }
    this.recusados.add(nome);
    return null;
  }
  inteiro(nome: string, valor: unknown): number | null {
    if (valor === null || valor === undefined || valor === "") return null;
    const numero = Number(valor);
    if (Number.isSafeInteger(numero) && Math.abs(numero) <= 2147483647)
      return numero;
    this.recusados.add(nome);
    return null;
  }
  texto(valor: unknown, maximo: number): string | null {
    if (typeof valor !== "string" && typeof valor !== "number") return null;
    return String(valor).trim().slice(0, maximo) || null;
  }
  sinal(nome: string, valor: unknown): boolean | null {
    if (valor === null || valor === undefined) return null;
    if (valor === true || valor === "Y") return true;
    if (valor === false || valor === "N") return false;
    this.recusados.add(nome);
    return null;
  }
}

export function normalizarComplemento(venda: SaiposCompleteSale) {
  const l = new Leitor();
  const totais = l.objeto("totals", venda.totals),
    entrega = l.objeto("delivery", venda.delivery),
    entregador = l.objeto("delivery_man", venda.delivery_man),
    mesa = l.objeto("table_order", venda.table_order),
    ficha = l.objeto("ticket", venda.ticket),
    turno = l.objeto("store_shift", venda.store_shift),
    agenda = l.objeto("schedule", venda.schedule);

  const listaPagamentos = l.lista("payments", venda.payments);
  let pagamentosLegiveis = listaPagamentos !== null;
  const pagamentos = (listaPagamentos ?? []).flatMap((p, ordem) => {
    const valorCentavos = l.centavos("payments", p.payment_amount);
    if (valorCentavos === null) {
      l.recusados.add("payments");
      pagamentosLegiveis = false;
      return [];
    }
    return [
      {
        ordem,
        forma: l.texto(p.desc_store_payment_type, 120),
        valorCentavos,
        trocoParaCentavos: l.centavos("payments", p.change_for),
      },
    ];
  });
  const transacoes = (
    [
      ["SMARTPOS", "payment_transaction_smartpos"],
      ["TEF", "payment_transaction_tef"],
    ] as const
  ).flatMap(([tipo, bloco]) =>
    (l.lista(bloco, venda[bloco]) ?? []).flatMap((t, ordem) => {
      const valorCentavos = l.centavos(bloco, t.payment_amount);
      if (valorCentavos === null) {
        l.recusados.add(bloco);
        return [];
      }
      return [
        {
          tipo: tipo as string,
          ordem,
          valorCentavos,
          aprovada: l.sinal(bloco, t.approved),
          cancelada: l.sinal(bloco, t.cancelled),
          bandeira: l.texto(t.card_label, 80),
          metodo: l.texto(t.payment_method, 80),
        },
      ];
    }),
  );

  const complemento = {
    numeroPedido: l.texto(venda.sale_number, 40),
    turnoNome: l.texto(turno.desc_store_shift, 120),
    agendadaPara: l.texto(agenda.schedule_datetime, 40),
    itensCentavos: l.centavos(
      "totals",
      totais.total_amount_items ?? venda.total_amount_items,
    ),
    descontoCentavos: l.centavos(
      "totals",
      totais.total_discount ?? venda.total_discount,
    ),
    acrescimoCentavos: l.centavos(
      "totals",
      totais.total_increase ?? venda.total_increase,
    ),
    entregaCentavos: l.centavos("delivery", entrega.delivery_fee),
    servicoCentavos: l.centavos(
      "table_order",
      mesa.total_service_charge_amount,
    ),
    entregaPor: l.texto(entrega.delivery_by, 20),
    bairro: l.texto(entrega.district, 120),
    cidade: l.texto(entrega.city, 120),
    entregadorId: l.texto(entregador.id_store_delivery_man, 40),
    entregadorNome: l.texto(entregador.delivery_man_name, 120),
    mesaId: l.texto(mesa.id_store_table, 40),
    comandaId: l.texto(mesa.id_store_order_card, 40),
    mesaStatus: l.inteiro("table_order", mesa.id_table_order_status),
    clientesMesa: l.inteiro("table_order", mesa.customers_on_table),
    ficha: l.texto(ficha.number, 40),
    qtdPagamentos: pagamentosLegiveis ? pagamentos.length : null,
    diferencaPagamentos:
      pagamentosLegiveis && pagamentos.length
        ? pagamentos.reduce((s, p) => s + p.valorCentavos, 0) -
          Math.round(venda.total_amount * 100)
        : null,
  };
  return {
    complemento: { ...complemento, blocosRecusados: [...l.recusados].sort() },
    pagamentos,
    transacoes,
  };
}

const dia = (valor: string | null | undefined) => {
  const parte = valor?.slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(parte) ? parte : null;
};
export function normalizarLancamento(
  registro: SaiposFinancialEntry,
  loja: number,
) {
  if (registro.id_store !== loja)
    throw new SaiposError("store", "Lançamento pertence a outra loja.");
  const vencimento = dia(registro.date);
  const versaoSaiposEm = new Date(registro.updated_at + "-03:00");
  if (
    !vencimento ||
    !Number.isFinite(versaoSaiposEm.getTime()) ||
    Math.abs(registro.amount) >= 1e14
  )
    throw new SaiposError("format", "Lançamento Saipos fora do contrato.");
  const cortar = (v: string | null | undefined, n: number) =>
    v?.trim().slice(0, n) || null;
  return {
    lancamentoExternoId: String(registro.id_store_fin_transaction),
    valorInformado: registro.amount.toFixed(2),
    vencimento,
    pagamento: dia(registro.payment_date),
    emissao: dia(registro.issuance_date),
    pago: registro.paid === "Y",
    conciliado: registro.conciliated ? registro.conciliated === "Y" : null,
    descricao: cortar(registro.desc_store_fin_transaction, 300),
    categoria: cortar(registro.desc_store_category_financial, 200),
    conta: cortar(registro.desc_store_bank_account, 200),
    forma: cortar(registro.desc_store_payment_method, 200),
    fornecedor: cortar(registro.provider_trade_name, 200),
    versaoSaiposEm,
  };
}

export const DIAS_POR_PERIODO = 15;
/** Divide o histórico em períodos de até 15 dias, sem lacuna nem sobreposição. */
export function dividirPeriodos(de: string, ate: string) {
  const periodos: { de: string; ate: string }[] = [];
  for (let inicio = de; inicio <= ate;) {
    const fim = [diaDeslocado(inicio, DIAS_POR_PERIODO - 1), ate].sort()[0];
    periodos.push({ de: inicio, ate: fim });
    inicio = diaDeslocado(fim, 1);
  }
  return periodos;
}

/**
 * Recua a cobertura só por períodos CONCLUÍDOS e encostados uns nos outros.
 * Um buraco no meio (erro, pendente ou vazio) interrompe o recuo.
 */
export function recuarCobertura(
  cobertura: string,
  concluidos: { de: string; ate: string }[],
) {
  let atual = cobertura;
  for (const p of [...concluidos].sort((a, b) => b.ate.localeCompare(a.ate)))
    if (p.de < atual && p.ate >= diaDeslocado(atual, -1)) atual = p.de;
  return atual;
}

/** Dias de turno relidos em toda rodada, para alterações tardias (3 a 14). */
export function diasDeRevisao(valor = process.env.SAIPOS_REVIEW_DAYS) {
  if (!valor) return 3;
  const dias = Number(valor);
  if (!Number.isInteger(dias) || dias < 3 || dias > 14)
    throw new SaiposError(
      "configuration",
      "SAIPOS_REVIEW_DAYS deve ser um número inteiro de 3 a 14.",
    );
  return dias;
}
