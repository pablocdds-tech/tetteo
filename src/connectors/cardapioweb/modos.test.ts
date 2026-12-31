import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAPACIDADES_PADRAO_CW,
  capacidadesEfetivasCw,
  capacidadesGravadasCw,
  modoCw,
  podeCw,
} from "./modos";

const tudo = Object.fromEntries(
  Object.keys(CAPACIDADES_PADRAO_CW).map((c) => [c, true]),
);

test("sem configuração o modo é Observação: só leitura, nada no PDV nem no fornecedor", () => {
  assert.equal(modoCw(undefined), "OBSERVACAO");
  assert.equal(modoCw("QUALQUER"), "OBSERVACAO");
  assert.equal(podeCw(null, "receberPedidos"), true);
  for (const c of [
    "publicarNoPdv",
    "enviarPedidos",
    "sincronizarStatus",
    "aceitarAutomaticamente",
  ] as const)
    assert.equal(podeCw(null, c), false);
});

test("o modo é o teto: capacidade ligada fora do modo não vale", () => {
  const gravadas = capacidadesGravadasCw(tudo);
  const observacao = capacidadesEfetivasCw("OBSERVACAO", gravadas);
  assert.equal(observacao.publicarNoPdv, false);
  assert.equal(observacao.enviarPedidos, false);
  const gestao = capacidadesEfetivasCw("GESTAO", gravadas);
  assert.equal(gestao.publicarNoPdv, true);
  assert.equal(gestao.enviarPedidos, false);
  assert.equal(gestao.sincronizarStatus, false);
  const assistida = capacidadesEfetivasCw("ASSISTIDA", gravadas);
  assert.equal(assistida.enviarPedidos, true);
  assert.equal(assistida.sincronizarStatus, true);
});

test("efeitos ainda não construídos nunca ficam ativos, nem no modo mais alto", () => {
  const pdv = capacidadesEfetivasCw(
    "PDV_PRINCIPAL",
    capacidadesGravadasCw(tudo),
  );
  assert.equal(pdv.alimentarFinanceiro, false);
  assert.equal(pdv.movimentarEstoque, false);
  assert.equal(pdv.imprimirPedidos, false);
});

test("aceite automático depende de sincronizar status; valores estranhos são ignorados", () => {
  const g = capacidadesGravadasCw({
    aceitarAutomaticamente: true,
    sincronizarStatus: false,
    receberPedidos: "sim",
    intruso: true,
  });
  assert.equal(g.receberPedidos, true);
  assert.equal("intruso" in g, false);
  assert.equal(
    capacidadesEfetivasCw("ASSISTIDA", g).aceitarAutomaticamente,
    false,
  );
});
