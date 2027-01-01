import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  chaveDoCanal,
  montarMargemPorCanal,
  nomeDoCanal,
  percentualEmBps,
  taxaVigente,
  type TaxaDoCanal,
  type VendasDoCanalNoDia,
} from "./canais";

const venda = (
  canal: string,
  dia: string,
  vendas: number,
  totalCentavos: number,
  produtosCentavos = totalCentavos,
): VendasDoCanalNoDia => ({
  canal,
  dia,
  vendas,
  totalCentavos,
  produtosCentavos,
});

const taxa = (
  canal: string,
  vigenteDesde: string,
  percentualBps: number,
  fixoCentavos = 0,
): TaxaDoCanal => ({ canal, vigenteDesde, percentualBps, fixoCentavos });

const SEM_CMV = {
  tipo: "INDISPONIVEL" as const,
  centavos: null,
  receitaCentavos: null,
};

test("taxa vigente: a de maior vigência que não passa do dia", () => {
  const taxas = [
    taxa("ifood", "2027-01-01", 1200),
    taxa("ifood", "2027-02-01", 2300),
    taxa("salao", "2027-01-01", 0),
  ];
  assert.equal(taxaVigente(taxas, "ifood", "2026-12-31"), null);
  assert.equal(taxaVigente(taxas, "ifood", "2027-01-31")?.percentualBps, 1200);
  assert.equal(taxaVigente(taxas, "ifood", "2027-02-01")?.percentualBps, 2300);
  assert.equal(taxaVigente(taxas, "retirada", "2027-02-01"), null);
});

test("receita, vendas, ticket médio e taxa (percentual + fixo por pedido)", () => {
  const r = montarMargemPorCanal({
    vendas: [venda("ifood", "2027-01-10", 4, 40_000)],
    taxas: [taxa("ifood", "2027-01-01", 1200, 100)],
    cmv: SEM_CMV,
    ultimoDia: "2027-01-31",
  });
  const c = r.canais[0];
  assert.equal(c.receitaCentavos, 40_000);
  assert.equal(c.vendas, 4);
  assert.equal(c.ticketMedioCentavos, 10_000);
  // 12% de 400,00 = 48,00 + 4 × 1,00 = 52,00
  assert.equal(c.taxa.centavos, 5_200);
  assert.equal(c.taxa.efetivaBps, 1300);
  assert.equal(c.depoisDaTaxaCentavos, 34_800);
  // Sem CMV: fica só a sobra depois da taxa.
  assert.equal(c.cmvCentavos, null);
  assert.equal(c.margemCentavos, null);
  assert.equal(c.margemBps, null);
});

test("sem taxa cadastrada: 'não cadastrada', nunca 0% — e o canal não tem margem", () => {
  const r = montarMargemPorCanal({
    vendas: [venda("ifood", "2027-01-10", 2, 20_000)],
    taxas: [],
    cmv: { tipo: "REAL", centavos: 8_000, receitaCentavos: 20_000 },
    ultimoDia: "2027-01-31",
  });
  const c = r.canais[0];
  assert.equal(c.taxa.situacao, "NAO_CADASTRADA");
  assert.equal(c.taxa.centavos, null);
  assert.equal(c.taxa.efetivaBps, null);
  assert.equal(c.depoisDaTaxaCentavos, null);
  assert.equal(c.margemCentavos, null);
  assert.equal(r.consolidado.taxaCentavos, null);
  assert.equal(r.consolidado.margemCentavos, null);
  assert.deepEqual(r.consolidado.canaisSemTaxa, ["ifood"]);
  // O CMV repartido continua conhecido.
  assert.equal(c.cmvCentavos, 8_000);
});

test("taxa de 0% cadastrada é taxa: o salão tem margem", () => {
  const r = montarMargemPorCanal({
    vendas: [venda("salao", "2027-01-10", 2, 20_000)],
    taxas: [taxa("salao", "2027-01-01", 0)],
    cmv: { tipo: "REAL", centavos: 8_000, receitaCentavos: 20_000 },
    ultimoDia: "2027-01-31",
  });
  assert.equal(r.canais[0].taxa.situacao, "CADASTRADA");
  assert.equal(r.canais[0].taxa.centavos, 0);
  assert.equal(r.canais[0].margemCentavos, 12_000);
  assert.equal(r.canais[0].margemBps, 6000);
});

test("vigência começando no meio do período: taxa parcial não fecha a margem", () => {
  const r = montarMargemPorCanal({
    vendas: [
      venda("ifood", "2027-01-05", 1, 10_000),
      venda("ifood", "2027-01-20", 1, 10_000),
    ],
    taxas: [taxa("ifood", "2027-01-15", 1200)],
    cmv: SEM_CMV,
    ultimoDia: "2027-01-31",
  });
  assert.equal(r.canais[0].taxa.situacao, "PARCIAL");
  assert.equal(r.canais[0].taxa.vendasSemTaxa, 1);
  assert.equal(r.canais[0].taxa.centavos, null);
});

test("a taxa muda no meio do período: cada dia usa a regra que valia", () => {
  const r = montarMargemPorCanal({
    vendas: [
      venda("ifood", "2027-01-10", 1, 10_000),
      venda("ifood", "2027-02-10", 1, 10_000),
    ],
    taxas: [
      taxa("ifood", "2027-01-01", 1200),
      taxa("ifood", "2027-02-01", 2300),
    ],
    cmv: SEM_CMV,
    ultimoDia: "2027-02-28",
  });
  assert.equal(r.canais[0].taxa.centavos, 1_200 + 2_300);
  assert.equal(r.canais[0].taxa.vigente?.percentualBps, 2300);
});

test("CMV % do período aplicado igualmente: a soma dos canais devolve o CMV", () => {
  // CMV de 30.000 sobre 75.000 de receita de produtos = 40%.
  const r = montarMargemPorCanal({
    vendas: [
      venda("ifood", "2027-01-10", 10, 5_000_000, 4_500_000),
      venda("salao", "2027-01-10", 10, 3_000_000, 3_000_000),
    ],
    taxas: [taxa("ifood", "2027-01-01", 2300), taxa("salao", "2027-01-01", 0)],
    cmv: { tipo: "ESTIMADO", centavos: 3_000_000, receitaCentavos: 7_500_000 },
    ultimoDia: "2027-01-31",
  });
  assert.equal(r.cmvBps, 4000);
  const [ifood, salao] = r.canais;
  assert.equal(ifood.canal, "ifood");
  // A base do CMV é a receita de PRODUTOS (sem entrega), não o total.
  assert.equal(ifood.cmvCentavos, 1_800_000);
  assert.equal(salao.cmvCentavos, 1_200_000);
  assert.equal(r.consolidado.cmvCentavos, 3_000_000);
  // iFood: 50.000 − 23% (11.500) − 18.000 = 20.500
  assert.equal(ifood.margemCentavos, 2_050_000);
  assert.equal(ifood.margemBps, 4100);
  assert.equal(salao.margemCentavos, 1_800_000);
  assert.equal(salao.margemBps, 6000);
});

test("consolidado é a SOMA dos valores, nunca a média dos percentuais", () => {
  // Canal A: R$ 100 mil a 25% de margem; canal B: R$ 10 mil a 75%.
  // A média dos percentuais daria 50%; a soma dá (25.000 + 7.500) ÷ 110.000.
  const r = montarMargemPorCanal({
    vendas: [
      venda("a", "2027-01-10", 1000, 10_000_000),
      venda("b", "2027-01-10", 50, 1_000_000),
    ],
    taxas: [taxa("a", "2027-01-01", 5000), taxa("b", "2027-01-01", 0)],
    cmv: { tipo: "REAL", centavos: 2_750_000, receitaCentavos: 11_000_000 },
    ultimoDia: "2027-01-31",
  });
  const a = r.canais.find((c) => c.canal === "a")!;
  const b = r.canais.find((c) => c.canal === "b")!;
  assert.equal(a.margemBps, 2500);
  assert.equal(b.margemBps, 7500);
  const c = r.consolidado;
  assert.equal(c.receitaCentavos, 11_000_000);
  assert.equal(c.vendas, 1050);
  assert.equal(c.taxaCentavos, 5_000_000);
  assert.equal(c.margemCentavos, a.margemCentavos! + b.margemCentavos!);
  assert.equal(c.margemCentavos, 3_250_000);
  assert.equal(c.margemBps, 2955); // 29,55%, não 50%
  assert.notEqual(c.margemBps, 5000);
  // Ticket médio também sai da soma: 110.000 ÷ 1.050, não a média dos tickets.
  assert.equal(c.ticketMedioCentavos, 10_476);
});

test("sem vendas: nada de zero disfarçado", () => {
  const r = montarMargemPorCanal({
    vendas: [],
    taxas: [taxa("ifood", "2027-01-01", 1200)],
    cmv: SEM_CMV,
    ultimoDia: "2027-01-31",
  });
  assert.equal(r.canais.length, 0);
  assert.equal(r.consolidado.ticketMedioCentavos, null);
  assert.equal(r.consolidado.taxaCentavos, null);
  assert.equal(r.consolidado.margemBps, null);
});

test("os canais vêm do maior para o menor em receita", () => {
  const r = montarMargemPorCanal({
    vendas: [
      venda("b", "2027-01-10", 1, 100),
      venda("a", "2027-01-10", 1, 900),
    ],
    taxas: [],
    cmv: SEM_CMV,
    ultimoDia: "2027-01-31",
  });
  assert.deepEqual(
    r.canais.map((c) => c.canal),
    ["a", "b"],
  );
});

test("chave e nome do canal", () => {
  assert.equal(chaveDoCanal(" iFood "), "ifood");
  assert.equal(chaveDoCanal("Salão"), "salao");
  assert.equal(chaveDoCanal("Cardápio Web"), "cardapio-web");
  assert.equal(chaveDoCanal(null), "sem-origem");
  assert.equal(chaveDoCanal("  "), "sem-origem");
  assert.equal(nomeDoCanal("ifood"), "iFood");
  assert.equal(nomeDoCanal("sem-origem"), "Sem origem informada");
  assert.equal(nomeDoCanal("anota-ai"), "Anota Ai");
});

test("percentual digitado vira pontos-base", () => {
  assert.equal(percentualEmBps("12"), 1200);
  assert.equal(percentualEmBps("12,5"), 1250);
  assert.equal(percentualEmBps("0"), 0);
  assert.equal(percentualEmBps("23.75%"), 2375);
  assert.equal(percentualEmBps("100"), 10_000);
  assert.equal(percentualEmBps("100,01"), null);
  assert.equal(percentualEmBps(""), null);
  assert.equal(percentualEmBps("abc"), null);
});
