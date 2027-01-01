import { z } from "zod";

import { dividir, fatia, pontosBase } from "@/lib/exato";

import { diaIntegrado, dinheiroIntegrado } from "./financeiro-integrado";

/**
 * MARGEM POR CANAL — quanto cada canal de venda deixa depois da taxa dele.
 *
 * Canal é a ORIGEM da venda (iFood, salão, PDV do Tetteo…), uma só por venda:
 * um pedido do iFood retirado no balcão é iFood.
 *
 *     receita do canal
 *   − taxa do canal          (% sobre a venda + valor fixo por pedido)
 *   = sobra depois da taxa
 *   − CMV estimado do canal  (o CMV % do período, igual para todos)
 *   = margem de contribuição
 *
 * TAXA: vale a linha de maior vigência que não passa do dia da venda. Canal
 * sem taxa em algum dia com venda não tem margem — "taxa não cadastrada" não
 * é 0%. Canal sem comissão se cadastra com 0.
 *
 * CMV: o CMV por canal NÃO EXISTE (a venda da Saipos não é ligada à ficha
 * técnica). O que se faz é repartir o CMV do período na proporção da receita
 * de produtos de cada canal — todos os canais ficam com o mesmo CMV %. É uma
 * hipótese, e a tela diz isso.
 *
 * CONSOLIDADO: sempre a soma dos valores, e o percentual sai dessa soma —
 * nunca a média dos percentuais dos canais. Faltou taxa em um canal: o
 * consolidado não tem margem.
 *
 * Tudo em centavos inteiros e pontos-base; arredonda uma vez por linha.
 */

export type VendasDoCanalNoDia = {
  canal: string;
  /** Dia de operação, "AAAA-MM-DD". */
  dia: string;
  vendas: number;
  /** O que o cliente pagou (com entrega e serviço). Base da taxa. */
  totalCentavos: number;
  /** A receita que o CMV usa como denominador. Base do CMV do canal. */
  produtosCentavos: number;
};

export type TaxaDoCanal = {
  canal: string;
  /** "AAAA-MM-DD" */
  vigenteDesde: string;
  percentualBps: number;
  fixoCentavos: number;
};

export type CmvParaOsCanais = {
  tipo: "REAL" | "ESTIMADO" | "INDISPONIVEL";
  /** `null` quando indisponível. */
  centavos: number | null;
  /** A receita do período segundo o CMV. `null` sem vendas. */
  receitaCentavos: number | null;
};

/** A taxa que vale para o canal naquele dia; `null` se não há nenhuma. */
export function taxaVigente(
  taxas: TaxaDoCanal[],
  canal: string,
  dia: string,
): TaxaDoCanal | null {
  let melhor: TaxaDoCanal | null = null;
  for (const t of taxas)
    if (
      t.canal === canal &&
      t.vigenteDesde <= dia &&
      (!melhor || t.vigenteDesde > melhor.vigenteDesde)
    )
      melhor = t;
  return melhor;
}

export type SituacaoDaTaxa = "CADASTRADA" | "PARCIAL" | "NAO_CADASTRADA";

export type MargemDoCanal = {
  canal: string;
  receitaCentavos: number;
  produtosCentavos: number;
  vendas: number;
  /** Receita ÷ vendas. `null` sem vendas. */
  ticketMedioCentavos: number | null;
  taxa: {
    situacao: SituacaoDaTaxa;
    /** `null` quando falta taxa em algum dia com venda. */
    centavos: number | null;
    /** Taxa ÷ receita, em pontos-base — o custo efetivo do canal. */
    efetivaBps: number | null;
    /** A regra em vigor no último dia do período (para mostrar "12% + R$ 1"). */
    vigente: TaxaDoCanal | null;
    /** Vendas em dias sem taxa vigente. */
    vendasSemTaxa: number;
  };
  /** Receita − taxa. */
  depoisDaTaxaCentavos: number | null;
  /** CMV repartido pela receita de produtos. `null` sem CMV. */
  cmvCentavos: number | null;
  /** Receita − taxa − CMV. `null` se faltar taxa OU CMV. */
  margemCentavos: number | null;
  margemBps: number | null;
  margemPorVendaCentavos: number | null;
};

export type MargemPorCanal = {
  canais: MargemDoCanal[];
  consolidado: Omit<MargemDoCanal, "canal" | "taxa"> & {
    taxaCentavos: number | null;
    taxaEfetivaBps: number | null;
    /** Os canais com venda e sem taxa completa: por causa deles não há total. */
    canaisSemTaxa: string[];
  };
  /** O CMV % aplicado a todos os canais, em pontos-base. */
  cmvBps: number | null;
};

const porVenda = (centavos: number | null, vendas: number) =>
  centavos === null || vendas <= 0
    ? null
    : Number(dividir(BigInt(centavos), BigInt(vendas)));

export function montarMargemPorCanal({
  vendas,
  taxas,
  cmv,
  ultimoDia,
}: {
  vendas: VendasDoCanalNoDia[];
  taxas: TaxaDoCanal[];
  cmv: CmvParaOsCanais;
  /** O último dia do período: a regra "em vigor" mostrada na tela é a dele. */
  ultimoDia: string;
}): MargemPorCanal {
  const temCmv =
    cmv.centavos !== null &&
    cmv.receitaCentavos !== null &&
    cmv.receitaCentavos > 0;
  const porCanal = new Map<
    string,
    {
      receita: number;
      produtos: number;
      vendas: number;
      taxa: number;
      vendasSemTaxa: number;
      vendasComTaxa: number;
    }
  >();
  for (const v of vendas) {
    let c = porCanal.get(v.canal);
    if (!c) {
      c = {
        receita: 0,
        produtos: 0,
        vendas: 0,
        taxa: 0,
        vendasSemTaxa: 0,
        vendasComTaxa: 0,
      };
      porCanal.set(v.canal, c);
    }
    c.receita += v.totalCentavos;
    c.produtos += v.produtosCentavos;
    c.vendas += v.vendas;
    const regra = taxaVigente(taxas, v.canal, v.dia);
    if (regra) {
      // Uma linha = um canal num dia: o arredondamento acontece aqui.
      c.taxa +=
        fatia(v.totalCentavos, regra.percentualBps) +
        regra.fixoCentavos * v.vendas;
      c.vendasComTaxa += v.vendas;
    } else c.vendasSemTaxa += v.vendas;
  }

  const canais: MargemDoCanal[] = [...porCanal.entries()]
    .map(([canal, c]) => {
      const situacao: SituacaoDaTaxa =
        c.vendasSemTaxa === 0
          ? "CADASTRADA"
          : c.vendasComTaxa > 0
            ? "PARCIAL"
            : "NAO_CADASTRADA";
      const taxa = situacao === "CADASTRADA" ? c.taxa : null;
      const depois = taxa === null ? null : c.receita - taxa;
      const cmvDoCanal = temCmv
        ? Number(
            dividir(
              BigInt(c.produtos) * BigInt(cmv.centavos!),
              BigInt(cmv.receitaCentavos!),
            ),
          )
        : null;
      const margem =
        depois === null || cmvDoCanal === null ? null : depois - cmvDoCanal;
      return {
        canal,
        receitaCentavos: c.receita,
        produtosCentavos: c.produtos,
        vendas: c.vendas,
        ticketMedioCentavos: porVenda(c.receita, c.vendas),
        taxa: {
          situacao,
          centavos: taxa,
          efetivaBps: taxa === null ? null : pontosBase(taxa, c.receita),
          vigente: taxaVigente(taxas, canal, ultimoDia),
          vendasSemTaxa: c.vendasSemTaxa,
        },
        depoisDaTaxaCentavos: depois,
        cmvCentavos: cmvDoCanal,
        margemCentavos: margem,
        margemBps: margem === null ? null : pontosBase(margem, c.receita),
        margemPorVendaCentavos: porVenda(margem, c.vendas),
      };
    })
    .sort(
      (a, b) =>
        b.receitaCentavos - a.receitaCentavos || a.canal.localeCompare(b.canal),
    );

  // O consolidado é SOMA. O percentual sai da soma, nunca da média.
  const soma = (f: (c: MargemDoCanal) => number) =>
    canais.reduce((s, c) => s + f(c), 0);
  const receita = soma((c) => c.receitaCentavos);
  const quantidade = soma((c) => c.vendas);
  const canaisSemTaxa = canais
    .filter((c) => c.taxa.situacao !== "CADASTRADA")
    .map((c) => c.canal);
  const taxaTotal =
    canais.length && !canaisSemTaxa.length
      ? soma((c) => c.taxa.centavos!)
      : null;
  const depois = taxaTotal === null ? null : receita - taxaTotal;
  const cmvTotal = temCmv && canais.length ? soma((c) => c.cmvCentavos!) : null;
  const margem =
    depois === null || cmvTotal === null ? null : depois - cmvTotal;
  return {
    canais,
    consolidado: {
      receitaCentavos: receita,
      produtosCentavos: soma((c) => c.produtosCentavos),
      vendas: quantidade,
      ticketMedioCentavos: porVenda(receita, quantidade),
      taxaCentavos: taxaTotal,
      taxaEfetivaBps:
        taxaTotal === null ? null : pontosBase(taxaTotal, receita),
      canaisSemTaxa,
      depoisDaTaxaCentavos: depois,
      cmvCentavos: cmvTotal,
      margemCentavos: margem,
      margemBps: margem === null ? null : pontosBase(margem, receita),
      margemPorVendaCentavos: porVenda(margem, quantidade),
    },
    cmvBps: temCmv ? pontosBase(cmv.centavos!, cmv.receitaCentavos!) : null,
  };
}

// ---------------------------------------------------------------------------
// O nome do canal
// ---------------------------------------------------------------------------

export const CANAL_SEM_ORIGEM = "sem-origem";
export const CANAL_PDV_TETTEO = "pdv-tetteo";

/** A origem da venda como chave estável: sem acento, caixa e espaços. */
export function chaveDoCanal(origem: string | null | undefined) {
  const limpa = (origem ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
  return limpa || CANAL_SEM_ORIGEM;
}

const NOMES: Record<string, string> = {
  ifood: "iFood",
  salao: "Salão",
  balcao: "Balcão",
  retirada: "Retirada",
  delivery: "Delivery próprio",
  telefone: "Telefone",
  whatsapp: "WhatsApp",
  "cardapio-web": "Cardápio Web",
  cardapioweb: "Cardápio Web",
  [CANAL_PDV_TETTEO]: "PDV do Tetteo",
  [CANAL_SEM_ORIGEM]: "Sem origem informada",
};

export function nomeDoCanal(chave: string) {
  return (
    NOMES[chave] ??
    chave
      .split("-")
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ")
  );
}

// ---------------------------------------------------------------------------
// O que entra pela rede
// ---------------------------------------------------------------------------

/** "12", "12,5", "12.75" → pontos-base (1250). Até duas casas, de 0 a 100. */
export function percentualEmBps(texto: string): number | null {
  const normal = texto.trim().replace(/%$/, "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(normal)) return null;
  const [inteiro, decimal = ""] = normal.split(".");
  const bps = Number(inteiro) * 100 + Number(decimal.padEnd(2, "0"));
  return bps > 10_000 ? null : bps;
}

export const taxaDeCanalEntrada = z.object({
  canal: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Canal inválido."),
  percentual: z
    .string()
    .trim()
    .refine(
      (v) => percentualEmBps(v) !== null,
      "Informe o percentual de 0 a 100, como 12 ou 12,5.",
    ),
  /** Valor fixo por pedido; vazio = nenhum. */
  fixo: z
    .union([z.literal(""), dinheiroIntegrado])
    .default("")
    .transform((v) => v || "0"),
  vigenteDesde: diaIntegrado,
});
