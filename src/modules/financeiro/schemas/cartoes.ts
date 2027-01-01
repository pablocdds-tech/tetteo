import { z } from "zod";

import { dataBancaria } from "./bancos";
import { diaIntegrado, dinheiroIntegrado } from "./financeiro-integrado";
import { planejarParcelas } from "./parcelas";

/**
 * CARTÃO DE CRÉDITO — em que fatura cai cada parcela.
 *
 * O cartão tem um dia de FECHAMENTO e um dia de VENCIMENTO. A compra entra na
 * primeira fatura que fecha no dia da compra ou depois (o dia do fechamento
 * ainda é da fatura que fecha); cada parcela seguinte cai na fatura do mês
 * seguinte. A fatura se chama pelo mês em que VENCE: "2027-03" é a que o dono
 * paga em março.
 *
 * MÊS CURTO: fechamento no dia 31 vira o último dia do mês (28 ou 29 de
 * fevereiro, 30 de abril) sem empurrar os meses seguintes — a mesma regra de
 * `vencimentosMensais`.
 *
 * VENCIMENTO: se o dia do vencimento é maior que o do fechamento, a fatura
 * vence no mesmo mês em que fecha (fecha 3, vence 10); senão, no mês seguinte
 * (fecha 25, vence 5). A decisão olha os DIAS DO CADASTRO, não as datas
 * ajustadas — assim duas faturas nunca recebem o mesmo mês.
 *
 * Tudo aqui é conta de calendário com texto "AAAA-MM-DD": não depende do fuso
 * de quem executa.
 */

/**
 * Prefixo da chave de criação do lançamento que representa uma fatura. É por
 * ele que a edição e o cancelamento manuais reconhecem (e recusam) a fatura.
 */
export const CHAVE_DE_FATURA = "fatura:";

const dois = (n: number) => String(n).padStart(2, "0");

/** Soma meses a um par ano/mês (mês de 1 a 12). */
function somarMeses(ano: number, mes: number, quantos: number) {
  const indice = ano * 12 + (mes - 1) + quantos;
  return { ano: Math.floor(indice / 12), mes: (indice % 12) + 1 };
}

/** O dia pedido naquele mês, ou o último dia quando o mês é mais curto. */
function diaNoMes(ano: number, mes: number, dia: number) {
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${dois(mes)}-${dois(Math.min(dia, ultimo))}`;
}

export type CicloDaFatura = {
  /** Mês do vencimento, "AAAA-MM". */
  referencia: string;
  /** "AAAA-MM-DD" */
  fechamento: string;
  /** "AAAA-MM-DD" */
  vencimento: string;
};

function validarDias(diaFechamento: number, diaVencimento: number) {
  for (const d of [diaFechamento, diaVencimento])
    if (!Number.isInteger(d) || d < 1 || d > 31)
      throw new Error("Os dias de fechamento e vencimento vão de 1 a 31.");
}

/** A fatura que FECHA no mês informado. */
export function cicloQueFechaEm(
  ano: number,
  mes: number,
  diaFechamento: number,
  diaVencimento: number,
): CicloDaFatura {
  validarDias(diaFechamento, diaVencimento);
  const vence =
    diaVencimento > diaFechamento ? { ano, mes } : somarMeses(ano, mes, 1);
  return {
    referencia: `${vence.ano}-${dois(vence.mes)}`,
    fechamento: diaNoMes(ano, mes, diaFechamento),
    vencimento: diaNoMes(vence.ano, vence.mes, diaVencimento),
  };
}

/** A fatura de uma referência ("AAAA-MM", o mês do vencimento). */
export function cicloDaReferencia(
  referencia: string,
  diaFechamento: number,
  diaVencimento: number,
): CicloDaFatura {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(referencia))
    throw new Error("Informe a fatura como AAAA-MM.");
  const [ano, mes] = referencia.split("-").map(Number);
  const fecha =
    diaVencimento > diaFechamento ? { ano, mes } : somarMeses(ano, mes, -1);
  return cicloQueFechaEm(fecha.ano, fecha.mes, diaFechamento, diaVencimento);
}

/** A fatura em que entra uma compra feita no dia informado. */
export function faturaDaCompra(
  dia: string,
  diaFechamento: number,
  diaVencimento: number,
): CicloDaFatura {
  dataBancaria(dia);
  const [ano, mes] = dia.split("-").map(Number);
  const desteMes = cicloQueFechaEm(ano, mes, diaFechamento, diaVencimento);
  // O dia do fechamento ainda entra na fatura que fecha.
  if (dia <= desteMes.fechamento) return desteMes;
  const seguinte = somarMeses(ano, mes, 1);
  return cicloQueFechaEm(
    seguinte.ano,
    seguinte.mes,
    diaFechamento,
    diaVencimento,
  );
}

/** Quantos meses separam duas referências "AAAA-MM" (b − a). */
function mesesEntre(a: string, b: string) {
  const [aa, am] = a.split("-").map(Number);
  const [ba, bm] = b.split("-").map(Number);
  return ba * 12 + bm - (aa * 12 + am);
}

export type ParcelaNoCartao = CicloDaFatura & {
  numero: number;
  centavos: number;
};

/**
 * Uma compra no cartão, parcela por parcela, cada uma na sua fatura.
 *
 * O valor é dividido por `planejarParcelas` — a mesma regra do lançamento
 * parcelado: a soma fecha com o total e os centavos que sobram ficam nas
 * primeiras parcelas.
 *
 * `primeiraReferencia` deixa a pessoa corrigir a primeira fatura quando o
 * banco fecha diferente do cadastro (compra no dia do fechamento que o banco
 * jogou para a fatura seguinte). Só um mês para cada lado: mais do que isso é
 * erro de data, não ajuste de ciclo.
 */
export function planejarCompraNoCartao({
  totalCentavos,
  vezes,
  dia,
  diaFechamento,
  diaVencimento,
  primeiraReferencia,
}: {
  totalCentavos: number;
  vezes: number;
  dia: string;
  diaFechamento: number;
  diaVencimento: number;
  primeiraReferencia?: string | null;
}): ParcelaNoCartao[] {
  const valores = planejarParcelas(totalCentavos, vezes, dia);
  const natural = faturaDaCompra(dia, diaFechamento, diaVencimento);
  let primeira = natural;
  if (primeiraReferencia && primeiraReferencia !== natural.referencia) {
    primeira = cicloDaReferencia(
      primeiraReferencia,
      diaFechamento,
      diaVencimento,
    );
    if (Math.abs(mesesEntre(natural.referencia, primeira.referencia)) > 1)
      throw new Error(
        "A primeira fatura só pode ser a do ciclo da compra, a anterior ou a seguinte.",
      );
  }
  const [ano, mes] = primeira.fechamento.split("-").map(Number);
  return valores.map((p, i) => {
    const fecha = somarMeses(ano, mes, i);
    return {
      numero: p.numero,
      centavos: p.centavos,
      ...cicloQueFechaEm(fecha.ano, fecha.mes, diaFechamento, diaVencimento),
    };
  });
}

/** O total de uma fatura: as parcelas que não foram canceladas. */
export function totalDaFatura(
  parcelas: { centavos: number; cancelada: boolean }[],
) {
  return parcelas.reduce((s, p) => s + (p.cancelada ? 0 : p.centavos), 0);
}

export type SituacaoDaFatura = "ABERTA" | "FECHADA" | "PAGA";

/**
 * ABERTA: ainda recebe compras (hoje não passou do fechamento).
 * FECHADA: passou do fechamento e ainda tem saldo a pagar.
 * PAGA: o que foi pago cobre o total.
 *
 * Fatura sem valor (todas as compras canceladas) nunca é "paga": segue a data.
 */
export function situacaoDaFatura({
  hoje,
  fechamento,
  totalCentavos,
  pagoCentavos,
}: {
  hoje: string;
  fechamento: string;
  totalCentavos: number;
  pagoCentavos: number;
}): SituacaoDaFatura {
  if (totalCentavos > 0 && pagoCentavos >= totalCentavos) return "PAGA";
  return hoje > fechamento ? "FECHADA" : "ABERTA";
}

const MESES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** "2027-03" → "mar/2027". */
export function nomeDaReferencia(referencia: string) {
  const [ano, mes] = referencia.split("-");
  return `${MESES[Number(mes) - 1] ?? mes}/${ano}`;
}

// ---------------------------------------------------------------------------
// O que entra pela rede
// ---------------------------------------------------------------------------

const texto = (n: number) => z.string().trim().max(n);
const id = texto(128).min(1);
const diaDoMes = z.coerce
  .number()
  .int("Informe um dia de 1 a 31.")
  .min(1, "Informe um dia de 1 a 31.")
  .max(31, "Informe um dia de 1 a 31.");

export const cartaoEntrada = z.object({
  id: texto(128)
    .nullish()
    .transform((v) => v || null),
  versao: z.coerce.number().int().nonnegative().default(0),
  chave: z.uuid().optional(),
  nome: texto(60).min(2, "Dê um nome ao cartão."),
  empresaId: id,
  contaId: id,
  diaFechamento: diaDoMes,
  diaVencimento: diaDoMes,
  /** Vazio = sem limite informado. */
  limite: z
    .union([z.literal(""), dinheiroIntegrado])
    .nullish()
    .transform((v) => v || null),
  ativo: z.boolean().default(true),
});

export const compraNoCartaoEntrada = z.object({
  chave: z.uuid(),
  cartaoId: id,
  descricao: texto(300).min(2, "Descreva a compra."),
  valor: dinheiroIntegrado,
  vezes: z.coerce.number().int().min(1).max(60).default(1),
  data: diaIntegrado,
  categoriaId: id,
  composeDre: z.boolean().default(true),
  observacao: texto(2000).default(""),
  primeiraReferencia: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Informe a fatura como AAAA-MM.")
    .nullish()
    .transform((v) => v || null),
});

export const pagamentoDeFaturaEntrada = z.object({
  chave: z.uuid(),
  faturaId: id,
  contaId: id,
  valor: dinheiroIntegrado,
  dataPagamento: diaIntegrado,
});
