import assert from "node:assert/strict";
import { test } from "node:test";

import {
  conversaoSuspeita,
  converterParcelas,
  lerQuantidade,
  memoriaDaConversao,
  unidadeBase,
  type Apresentacao,
  type Parcela,
} from "./conversao";

/**
 * Os exemplos são os da operação: refrigerante em fardo, catupiry em
 * bisnaga, frango em saco de porções, mussarela em peça. Nenhum dos números
 * é regra do sistema — todos vêm do cadastro, e os testes trocam o cadastro
 * para provar isso.
 */

const parcela = (
  apresentacaoId: string | null,
  quantidade: number,
): Parcela => ({
  apresentacaoId,
  milesimos: Math.round(quantidade * 1000),
});

function total(parcelas: Parcela[], apresentacoes: Apresentacao[]) {
  const r = converterParcelas(parcelas, apresentacoes);
  assert.ok(r.ok, r.ok ? "" : r.erro);
  return r;
}

test("CAIXA PARA UNIDADE: 2 fardos de 12 + 5 soltas = 29 unidades", () => {
  const refrigerante = [
    unidadeBase("UN"),
    { id: "fardo", rotulo: "Fardo c/ 12", fator: "12" },
  ];
  const r = total([parcela("fardo", 2), parcela(null, 5)], refrigerante);

  assert.equal(r.totalMilesimos, 29_000);
  assert.equal(
    memoriaDaConversao(r.parcelas, r.totalMilesimos, "UN"),
    "2 × Fardo c/ 12 + 5 un = 29 un",
  );
});

test("o fardo tem o tamanho que o cadastro disser", () => {
  const de6 = [
    unidadeBase("UN"),
    { id: "fardo", rotulo: "Fardo c/ 6", fator: "6" },
  ];
  assert.equal(
    total([parcela("fardo", 2), parcela(null, 5)], de6).totalMilesimos,
    17_000,
  );
});

test("KG PARA GRAMAS: 3 bisnagas de 1,5 kg + 400 g da aberta = 4,9 kg", () => {
  const catupiry = [
    unidadeBase("KG"),
    { id: "bisnaga", rotulo: "Bisnaga 1,5 kg", fator: "1.5" },
  ];
  const r = total([parcela("bisnaga", 3), parcela(null, 0.4)], catupiry);

  assert.equal(r.totalMilesimos, 4900);
  assert.equal(
    memoriaDaConversao(r.parcelas, r.totalMilesimos, "KG"),
    "3 × Bisnaga 1,5 kg + 0,4 kg = 4,9 kg",
  );
});

test("SACOS PARA PORÇÕES: 4 sacos de 15 + 7 soltas = 67 porções = 5,36 kg", () => {
  // O frango preparado é medido em KG. A porção tem 80 g, o saco tem 15.
  const frango = [
    unidadeBase("KG"),
    { id: "saco", rotulo: "Saco c/ 15 porções", fator: "1.2" },
    { id: "porcao", rotulo: "Porção 80 g", fator: "0.08" },
  ];
  const r = total([parcela("saco", 4), parcela("porcao", 7)], frango);

  assert.equal(r.totalMilesimos, 5360);
  assert.equal(
    memoriaDaConversao(r.parcelas, r.totalMilesimos, "KG"),
    "4 × Saco c/ 15 porções + 7 × Porção 80 g = 5,36 kg",
  );
});

test("mussarela: peças de peso real + peça aberta + porções de 180 g", () => {
  // Duas peças fechadas com o peso da etiqueta, uma aberta pesada na hora,
  // e trinta porções já separadas.
  const mussarela = [
    unidadeBase("KG"),
    { id: "porcao", rotulo: "Porção 180 g", fator: "0.18" },
  ];
  const r = total(
    [
      parcela(null, 12.35),
      parcela(null, 11.98),
      parcela(null, 1.25),
      parcela("porcao", 30),
    ],
    mussarela,
  );

  // 12,35 + 11,98 + 1,25 + 30 × 0,18 = 30,98 kg.
  assert.equal(r.totalMilesimos, 30_980);
  assert.equal(
    memoriaDaConversao(r.parcelas, r.totalMilesimos, "KG"),
    "12,35 kg + 11,98 kg + 1,25 kg + 30 × Porção 180 g = 30,98 kg",
  );
});

test("uma parcela só, na unidade base, dispensa a memória", () => {
  const r = total([parcela(null, 42)], [unidadeBase("KG")]);
  assert.equal(memoriaDaConversao(r.parcelas, r.totalMilesimos, "KG"), "42 kg");
});

test("parcela zerada não entra na conta nem na memória", () => {
  const apresentacoes = [
    unidadeBase("UN"),
    { id: "fardo", rotulo: "Fardo c/ 12", fator: "12" },
  ];
  const r = total([parcela("fardo", 0), parcela(null, 5)], apresentacoes);
  assert.equal(r.totalMilesimos, 5000);
  assert.equal(r.parcelas.length, 1);
});

test("CONTAGEM DE ESTOQUE ZERO: sem parcelas o total é zero — e é um total", () => {
  const r = total([], [unidadeBase("KG")]);
  assert.equal(r.totalMilesimos, 0);
});

test("embalagem de outro insumo é recusada", () => {
  const r = converterParcelas([parcela("fardo", 2)], [unidadeBase("UN")]);
  assert.equal(r.ok, false);
});

test("embalagem sem fator não converte — a tela não inventa a caixa", () => {
  const r = converterParcelas(
    [parcela("caixa", 2)],
    [unidadeBase("KG"), { id: "caixa", rotulo: "Caixa", fator: "0" }],
  );
  assert.equal(r.ok, false);
});

test("o fator quebrado arredonda uma vez, no milésimo", () => {
  // 3 porções de 0,3333 kg = 0,9999 → 1,000 kg.
  const r = total(
    [parcela("p", 3)],
    [unidadeBase("KG"), { id: "p", rotulo: "Porção", fator: "0.3333" }],
  );
  assert.equal(r.totalMilesimos, 1000);
});

// ---------------------------------------------------------------------------
// A leitura do campo
// ---------------------------------------------------------------------------

test("PRODUTO AINDA NÃO CONTADO: campo vazio é vazio, não zero", () => {
  assert.deepEqual(lerQuantidade(""), { ok: true, milesimos: null });
  assert.deepEqual(lerQuantidade("   "), { ok: true, milesimos: null });
  assert.deepEqual(lerQuantidade("0"), { ok: true, milesimos: 0 });
});

test("vírgula e ponto valem como decimal", () => {
  assert.deepEqual(lerQuantidade("12,5"), { ok: true, milesimos: 12_500 });
  assert.deepEqual(lerQuantidade("12.5"), { ok: true, milesimos: 12_500 });
  assert.deepEqual(lerQuantidade("1,250"), { ok: true, milesimos: 1250 });
  assert.deepEqual(lerQuantidade("0,08"), { ok: true, milesimos: 80 });
});

test("mais de três casas é recusado, e não arredondado escondido", () => {
  assert.equal(lerQuantidade("1,2345").ok, false);
  // Zeros à direita não são casas a mais.
  assert.deepEqual(lerQuantidade("1,2300"), { ok: true, milesimos: 1230 });
});

test("negativo e texto são recusados", () => {
  assert.equal(lerQuantidade("-3").ok, false);
  assert.equal(lerQuantidade("doze").ok, false);
});

// ---------------------------------------------------------------------------
// O alerta de unidade errada
// ---------------------------------------------------------------------------

test("4 fardos digitados como 4 unidades acendem o alerta", () => {
  const refrigerante = [
    unidadeBase("UN"),
    { id: "fardo", rotulo: "Fardo c/ 12", fator: "12" },
  ];
  const aviso = conversaoSuspeita(48_000, 4000, refrigerante);
  assert.ok(aviso?.includes("Fardo c/ 12"));
});

test("gramas lançados como quilos acendem o alerta", () => {
  assert.ok(conversaoSuspeita(4900, 4_900_000, [unidadeBase("KG")]));
  assert.ok(conversaoSuspeita(4_900_000, 4900, [unidadeBase("KG")]));
});

test("diferença comum não é tratada como erro de unidade", () => {
  const refrigerante = [
    unidadeBase("UN"),
    { id: "fardo", rotulo: "Fardo c/ 12", fator: "12" },
  ];
  assert.equal(conversaoSuspeita(48_000, 42_000, refrigerante), null);
  assert.equal(conversaoSuspeita(0, 42_000, refrigerante), null);
});
