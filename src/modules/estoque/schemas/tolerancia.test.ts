import assert from "node:assert/strict";
import { test } from "node:test";

import {
  conferir,
  toleranciaDoItem,
  type ItemParaConferir,
  type Tolerancia,
  type ToleranciasProprias,
} from "./conferencia";
import {
  descreverTolerancia,
  lerTolerancia,
  toleranciaParaCampos,
} from "./tolerancia";

/** PRECEDÊNCIA: insumo > categoria > contagem — e a tela e o servidor iguais. */

const item = (
  insumoId: string,
  categoria: string | null,
  contado: number,
  extra: Partial<ItemParaConferir> = {},
): ItemParaConferir => ({
  insumoId,
  nome: insumoId,
  categoria,
  unidade: "KG",
  esperadoMilesimos: 10_000,
  contadoMilesimos: contado,
  avariadoMilesimos: 0,
  custoExato: 300_000, // R$ 30/kg
  marcacao: null,
  recontar: false,
  justificado: false,
  apresentacoes: [],
  ...extra,
});

const daContagem: Tolerancia = { bps: 500, centavos: null }; // 5%
const proprias: ToleranciasProprias = {
  porInsumo: { file: { bps: null, centavos: null, milesimos: 100 } }, // 0,1 kg
  porCategoria: { queijos: { bps: 1_000, centavos: null, milesimos: null } }, // 10%
};

test("a regra do insumo vence a da categoria, que vence a da contagem", () => {
  assert.deepEqual(
    toleranciaDoItem(
      { insumoId: "file", categoria: "Queijos" },
      daContagem,
      proprias,
    ),
    { tolerancia: proprias.porInsumo.file, origem: "INSUMO" },
  );
  assert.deepEqual(
    toleranciaDoItem(
      { insumoId: "mussarela", categoria: "Queijos" },
      daContagem,
      proprias,
    ),
    { tolerancia: proprias.porCategoria.queijos, origem: "CATEGORIA" },
  );
  assert.deepEqual(
    toleranciaDoItem(
      { insumoId: "farinha", categoria: "Secos" },
      daContagem,
      proprias,
    ),
    { tolerancia: daContagem, origem: "CONTAGEM" },
  );
  assert.equal(
    toleranciaDoItem(
      { insumoId: "farinha", categoria: null },
      { bps: null, centavos: null },
      proprias,
    ).origem,
    null,
  );
});

test("a categoria casa sem diferença de maiúscula nem de espaço", () => {
  assert.equal(
    toleranciaDoItem(
      { insumoId: "x", categoria: "  QUEIJOS " },
      daContagem,
      proprias,
    ).origem,
    "CATEGORIA",
  );
});

test("um nível com todos os campos vazios não existe: a busca desce", () => {
  const vazias: ToleranciasProprias = {
    porInsumo: { file: { bps: null, centavos: null, milesimos: null } },
    porCategoria: {},
  };
  assert.equal(
    toleranciaDoItem({ insumoId: "file", categoria: null }, daContagem, vazias)
      .origem,
    "CONTAGEM",
  );
});

test("a regra mais específica vale INTEIRA — não herda campos do nível de baixo", () => {
  // Filé: 0,1 kg. Falta 0,08 kg = 0,8% → dentro, mesmo que a contagem
  // tivesse R$ 1 de limite (R$ 2,40 de impacto estourariam).
  const { linhas } = conferir(
    [item("file", "Carnes", 9_920)],
    { bps: null, centavos: 100 },
    proprias,
  );
  assert.equal(linhas[0].origemDaTolerancia, "INSUMO");
  assert.equal(linhas[0].dentroDaTolerancia, true);
  assert.equal(linhas[0].pedeDecisao, false);
});

test("na mesma contagem, cada item é medido pela própria régua", () => {
  // Todos faltando 0,8 kg de 10 kg = 8%.
  const { linhas, resumo } = conferir(
    [
      item("file", "Carnes", 9_200), // 0,1 kg → fora
      item("mussarela", "Queijos", 9_200), // 10% → dentro
      item("farinha", "Secos", 9_200), // 5% da contagem → fora
    ],
    daContagem,
    proprias,
  );
  const por = Object.fromEntries(linhas.map((l) => [l.insumoId, l]));
  assert.equal(por.file.dentroDaTolerancia, false);
  assert.equal(por.file.pedeDecisao, true);
  assert.equal(por.mussarela.dentroDaTolerancia, true);
  assert.equal(por.mussarela.pedeDecisao, false);
  assert.equal(por.farinha.dentroDaTolerancia, false);
  assert.equal(por.farinha.origemDaTolerancia, "CONTAGEM");
  assert.equal(resumo.pedemDecisao, 2);
  assert.ok(por.file.motivos.includes("FORA_DA_TOLERANCIA"));
  assert.ok(!por.mussarela.motivos.includes("FORA_DA_TOLERANCIA"));
});

test("contagem sem tolerância: só o item com régua própria trava", () => {
  const { linhas, resumo } = conferir(
    [item("file", "Carnes", 9_000), item("farinha", "Secos", 5_000)],
    { bps: null, centavos: null },
    proprias,
  );
  const por = Object.fromEntries(linhas.map((l) => [l.insumoId, l]));
  assert.equal(por.file.pedeDecisao, true);
  // Sem régua nenhuma, a diferença aparece e não trava — como sempre foi.
  assert.equal(por.farinha.pedeDecisao, false);
  assert.equal(por.farinha.origemDaTolerancia, null);
  assert.equal(resumo.pedemDecisao, 1);
});

test("tolerância em quantidade: no limite está dentro, um milésimo além está fora", () => {
  const regra: ToleranciasProprias = {
    porInsumo: { a: { bps: null, centavos: null, milesimos: 500 } },
    porCategoria: {},
  };
  const dentro = conferir([item("a", null, 9_500)], undefined, regra).linhas[0];
  const fora = conferir([item("a", null, 9_499)], undefined, regra).linhas[0];
  const sobra = conferir([item("a", null, 10_501)], undefined, regra).linhas[0];
  assert.equal(dentro.dentroDaTolerancia, true);
  assert.equal(fora.dentroDaTolerancia, false);
  assert.equal(sobra.dentroDaTolerancia, false);
});

test("com mais de um limite, precisa caber em todos", () => {
  const regra: ToleranciasProprias = {
    porInsumo: { a: { bps: 1_000, centavos: 1_000, milesimos: 1_000 } },
    porCategoria: {},
  };
  // Falta 0,5 kg: 5%, 0,5 kg — mas R$ 15, acima de R$ 10.
  const l = conferir([item("a", null, 9_500)], undefined, regra).linhas[0];
  assert.equal(l.dentroDaTolerancia, false);
});

test("justificar destrava o item fora da régua própria", () => {
  const l = conferir(
    [item("file", "Carnes", 9_000, { justificado: true })],
    undefined,
    proprias,
  ).linhas[0];
  assert.equal(l.dentroDaTolerancia, false);
  assert.equal(l.pedeDecisao, false);
});

test("ler o que foi digitado: vazio não é zero, e zero é limite de verdade", () => {
  assert.deepEqual(
    lerTolerancia({ quantidade: "", percentual: "", valor: "" }),
    {
      ok: true,
      tolerancia: { milesimos: null, bps: null, centavos: null },
    },
  );
  assert.deepEqual(
    lerTolerancia({ quantidade: "0,5", percentual: "2,5", valor: "20" }),
    { ok: true, tolerancia: { milesimos: 500, bps: 250, centavos: 2_000 } },
  );
  assert.deepEqual(
    lerTolerancia({ quantidade: "0", percentual: "", valor: "" }),
    {
      ok: true,
      tolerancia: { milesimos: 0, bps: null, centavos: null },
    },
  );
  assert.equal(
    lerTolerancia({ quantidade: "abc", percentual: "", valor: "" }).ok,
    false,
  );
  assert.equal(
    lerTolerancia({ quantidade: "", percentual: "150", valor: "" }).ok,
    false,
  );
  assert.equal(
    lerTolerancia({ quantidade: "-1", percentual: "", valor: "" }).ok,
    false,
  );
});

test("descrever e devolver aos campos", () => {
  const t = { milesimos: 500, bps: 250, centavos: 2_000 };
  assert.equal(
    descreverTolerancia(t, "kg").replace(/\u00a0/g, " "),
    "até 0,5 kg · até 2,5% · até R$ 20,00",
  );
  assert.equal(
    descreverTolerancia({ bps: 500, centavos: null }, "kg"),
    "até 5%",
  );
  assert.deepEqual(toleranciaParaCampos(t), {
    quantidade: "0,5",
    percentual: "2,5",
    valor: "20",
  });
  assert.deepEqual(toleranciaParaCampos(null), {
    quantidade: "",
    percentual: "",
    valor: "",
  });
});
