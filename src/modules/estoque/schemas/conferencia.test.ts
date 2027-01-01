import assert from "node:assert/strict";
import { test } from "node:test";

import { conferir, type ItemParaConferir } from "./conferencia";
import { unidadeBase } from "./conversao";

const item = (
  nome: string,
  esperado: number | null,
  contado: number | null,
  custo: number | null,
  extra: Partial<ItemParaConferir> = {},
): ItemParaConferir => ({
  insumoId: nome,
  nome,
  categoria: null,
  unidade: "KG",
  esperadoMilesimos: esperado === null ? null : Math.round(esperado * 1000),
  contadoMilesimos: contado === null ? null : Math.round(contado * 1000),
  avariadoMilesimos: 0,
  custoExato: custo === null ? null : Math.round(custo * 10_000),
  marcacao: null,
  recontar: false,
  justificado: false,
  apresentacoes: [unidadeBase("KG")],
  ...extra,
});

test("o exemplo da mussarela: esperado 48, contado 42, a R$ 34 o quilo", () => {
  const { linhas, resumo } = conferir([item("Mussarela", 48, 42, 34)]);
  const l = linhas[0];

  assert.equal(l.diferencaMilesimos, -6000);
  assert.equal(l.diferencaBps, -1250, "−12,5%");
  assert.equal(l.impactoCentavos, -20_400, "−R$ 204,00");
  assert.equal(resumo.valorFaltando, 20_400);
  assert.equal(resumo.liquido, -20_400);
});

test("a ordem é pelo dinheiro, não pela quantidade", () => {
  const { linhas } = conferir([
    item("Guardanapo", 1000, 700, 0.02),
    item("Picanha", 10, 8, 90),
    item("Farinha", 50, 50, 4),
  ]);
  assert.deepEqual(
    linhas.map((l) => l.nome),
    ["Picanha", "Guardanapo", "Farinha"],
  );
});

test("CONTAGEM DE ESTOQUE ZERO é contagem: a diferença é o saldo inteiro", () => {
  const { linhas, resumo } = conferir([item("Calabresa", 5, 0, 20)]);
  assert.equal(linhas[0].diferencaMilesimos, -5000);
  assert.equal(linhas[0].impactoCentavos, -10_000);
  assert.equal(resumo.contados, 1);
  assert.equal(resumo.naoContados, 0);
});

test("PRODUTO AINDA NÃO CONTADO não tem diferença nem vira falta", () => {
  const { linhas, resumo } = conferir([item("Calabresa", 5, null, 20)]);
  assert.equal(linhas[0].diferencaMilesimos, null);
  assert.equal(linhas[0].impactoCentavos, null);
  assert.deepEqual(linhas[0].motivos, ["NAO_CONTADO"]);
  assert.equal(resumo.naoContados, 1);
  assert.equal(resumo.valorFaltando, 0, "em branco não é sumiço");
});

test("não localizado é diferente de não contado e de zero", () => {
  const { linhas, resumo } = conferir([
    item("Azeite", 3, null, 40, { marcacao: "NAO_LOCALIZADO" }),
  ]);
  assert.deepEqual(linhas[0].motivos, ["NAO_LOCALIZADO"]);
  assert.equal(resumo.naoLocalizados, 1);
  assert.equal(resumo.naoContados, 0);
  assert.equal(resumo.valorFaltando, 0);
});

test("sem custo, o impacto é desconhecido — não zero", () => {
  const { linhas, resumo } = conferir([item("Novo", 10, 7, null)]);
  assert.equal(linhas[0].impactoCentavos, null);
  assert.ok(linhas[0].motivos.includes("SEM_CUSTO"));
  assert.equal(resumo.semCusto, 1);
  assert.equal(resumo.valorFaltando, 0);
});

test("sem saldo de referência não há divergência a medir", () => {
  const { linhas } = conferir([item("Novo", null, 7, 10)]);
  assert.equal(linhas[0].diferencaMilesimos, null);
  assert.deepEqual(linhas[0].motivos, ["SEM_REFERENCIA"]);
});

test("tolerância em percentual: no limite exato ainda está dentro", () => {
  const tolerancia = { bps: 500, centavos: null };
  const { linhas, resumo } = conferir(
    [item("No limite", 100, 95, 10), item("Passou", 100, 94.9, 10)],
    tolerancia,
  );
  const limite = linhas.find((l) => l.nome === "No limite")!;
  const passou = linhas.find((l) => l.nome === "Passou")!;

  assert.equal(limite.dentroDaTolerancia, true);
  assert.equal(limite.pedeDecisao, false);
  assert.equal(passou.dentroDaTolerancia, false);
  assert.equal(passou.pedeDecisao, true);
  assert.equal(resumo.dentroDaTolerancia, 1);
  assert.equal(resumo.foraDaTolerancia, 1);
  assert.equal(linhas[0].nome, "Passou", "o que pede decisão vem primeiro");
});

test("vale a tolerância mais apertada: passa no percentual e estoura no valor", () => {
  // 2% de 1.000 kg a R$ 50 são R$ 1.000 — dentro de 5%, fora de R$ 200.
  const { linhas } = conferir([item("Caro", 1000, 980, 50)], {
    bps: 500,
    centavos: 20_000,
  });
  assert.equal(linhas[0].dentroDaTolerancia, false);
});

test("o que apareceu do nada não está dentro de percentual nenhum", () => {
  const { linhas } = conferir([item("Surpresa", 0, 4, 10)], {
    bps: 500,
    centavos: null,
  });
  assert.equal(linhas[0].diferencaBps, null);
  assert.equal(linhas[0].dentroDaTolerancia, false);
});

test("justificar libera a aprovação sem apagar a divergência", () => {
  const { linhas, resumo } = conferir(
    [item("Mussarela", 48, 42, 34, { justificado: true })],
    { bps: 500, centavos: null },
  );
  assert.equal(linhas[0].pedeDecisao, false);
  assert.equal(linhas[0].impactoCentavos, -20_400);
  assert.equal(resumo.pedemDecisao, 0);
});

test("sem tolerância cadastrada nada trava — a diferença só aparece", () => {
  const { linhas, resumo } = conferir([item("Mussarela", 48, 42, 34)]);
  assert.equal(linhas[0].pedeDecisao, false);
  assert.equal(resumo.pedemDecisao, 0);
  assert.equal(resumo.foraDaTolerancia, 1);
});

test("RECONTAGEM SOLICITADA trava até ser refeita", () => {
  const { linhas, resumo } = conferir([
    item("Mussarela", 48, 48, 34, { recontar: true }),
  ]);
  assert.equal(linhas[0].pedeDecisao, true);
  assert.ok(linhas[0].motivos.includes("RECONTAR"));
  assert.equal(resumo.pedemDecisao, 1);
});

test("o avariado estava na prateleira: entra para achar a diferença", () => {
  // Esperado 10, 8 bons e 2 estourados: não falta nada.
  const { linhas } = conferir([
    item("Molho", 10, 8, 12, { avariadoMilesimos: 2000 }),
  ]);
  assert.equal(linhas[0].diferencaMilesimos, 0);
  assert.ok(linhas[0].motivos.includes("AVARIADO"));
});

test("unidade trocada é apontada, e não tratada como sumiço comum", () => {
  const { linhas } = conferir([
    item("Refrigerante", 48, 4, 3, {
      unidade: "UN",
      apresentacoes: [
        unidadeBase("UN"),
        { id: "fardo", rotulo: "Fardo c/ 12", fator: "12" },
      ],
    }),
  ]);
  assert.ok(linhas[0].motivos.includes("CONVERSAO_SUSPEITA"));
  assert.ok(linhas[0].avisoDeConversao?.includes("Fardo c/ 12"));
});

test("sobra e falta não se anulam no resumo", () => {
  const { resumo } = conferir([
    item("Falta", 10, 8, 10),
    item("Sobra", 10, 13, 10),
    item("Bate", 10, 10, 10),
  ]);
  assert.equal(resumo.valorFaltando, 2000);
  assert.equal(resumo.valorSobrando, 3000);
  assert.equal(resumo.liquido, 1000);
  assert.equal(resumo.semDiferenca, 1);
});
