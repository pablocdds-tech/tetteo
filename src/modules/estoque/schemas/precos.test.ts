import assert from "node:assert/strict";
import { test } from "node:test";

import { agruparCompras, variacaoDePreco } from "./precos";

const linha = (
  notaId: string,
  dia: string,
  milesimos: number,
  centavos: number,
  fornecedor = "Laticínio fictício",
) => ({
  notaId,
  recebidaEm: new Date(`${dia}T00:00:00Z`),
  lancadaEm: new Date(`${dia}T12:00:00Z`),
  fornecedor,
  numero: notaId,
  milesimos,
  centavos,
});

test("mussarela de R$ 38 para R$ 44 o quilo: sobe 15,79% e custa R$ 120 a mais em 20 kg", () => {
  const variacao = variacaoDePreco(
    agruparCompras([
      linha("1", "2026-12-01", 10_000, 38_000),
      linha("2", "2026-12-20", 20_000, 88_000, "Outro fornecedor"),
    ]),
  );
  assert.equal(variacao?.bps, 1_579);
  assert.equal(variacao?.impactoCentavos, 12_000);
  assert.equal(variacao?.ultima.fornecedor, "Outro fornecedor");
});

test("queda de preço sai negativa", () => {
  const variacao = variacaoDePreco(
    agruparCompras([
      linha("1", "2026-12-01", 10_000, 40_000),
      linha("2", "2026-12-20", 10_000, 30_000),
    ]),
  );
  assert.equal(variacao?.bps, -2_500);
  assert.equal(variacao?.impactoCentavos, -10_000);
});

test("caixa de 10 kg e saco de 5 kg se comparam por quilo", () => {
  const variacao = variacaoDePreco(
    agruparCompras([
      linha("caixa", "2026-12-01", 10_000, 20_000),
      linha("saco", "2026-12-10", 5_000, 10_000),
    ]),
  );
  assert.equal(variacao?.bps, 0);
});

test("dois itens da mesma nota são uma compra só, pelo preço médio", () => {
  const compras = agruparCompras([
    linha("1", "2026-12-01", 10_000, 30_000),
    linha("1", "2026-12-01", 10_000, 50_000),
  ]);
  assert.equal(compras.length, 1);
  assert.equal(compras[0].custoExato, 400_000);
  assert.equal(variacaoDePreco(compras), null);
});

test("bonificação com valor zero não vira preço", () => {
  const compras = agruparCompras([
    linha("1", "2026-12-01", 10_000, 30_000),
    linha("brinde", "2026-12-05", 2_000, 0),
    linha("3", "2026-12-10", 10_000, 33_000),
  ]);
  assert.equal(variacaoDePreco(compras)?.bps, 1_000);
});

test("duas notas do mesmo dia: vale a ordem de lançamento", () => {
  const cedo = linha("cedo", "2026-12-01", 1_000, 1_000);
  const tarde = {
    ...linha("tarde", "2026-12-01", 1_000, 2_000),
    lancadaEm: new Date("2026-12-01T18:00:00Z"),
  };
  assert.equal(agruparCompras([cedo, tarde])[0].notaId, "tarde");
});
