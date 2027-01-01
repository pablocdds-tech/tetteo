import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { montarMotivo } from "../schemas/perdas";

import { listarMovimentos, registrarSaida, resumoDePerdas } from "./movimentos";

/**
 * AS PERDAS, contra um banco de verdade: a chave contra o duplo envio, o
 * resumo em centavos e o filtro de movimentos por insumo.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

async function cenario() {
  const org = await db.organizacao.create({
    data: { nome: "Perdas fictícias", slug: randomUUID() },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: { nome: "Ana", email: `${randomUUID()}@example.test` },
  });
  const ctx = (permissoes: string[]): ContextoSessao => ({
    organizacao: org,
    usuario: { ...usuario, avatarUrl: null },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    permissoes: new Set(permissoes),
    ehDiretor: false,
    podeVerRedeInteira: false,
  });
  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const mussarela = await db.insumo.create({
    data: {
      organizacaoId: org.id,
      nome: "Mussarela",
      unidadeMedida: "KG",
      custoMedio: "34",
    },
  });
  const tomate = await db.insumo.create({
    data: {
      organizacaoId: org.id,
      nome: "Tomate",
      unidadeMedida: "KG",
      custoMedio: "6",
    },
  });
  await db.posicaoEstoque.create({
    data: {
      unidadeId: unidade.id,
      localId: camara.id,
      insumoId: mussarela.id,
      quantidade: "10",
    },
  });
  const saldo = async (insumoId: string) =>
    String(
      (
        await db.posicaoEstoque.findUniqueOrThrow({
          where: { localId_insumoId: { localId: camara.id, insumoId } },
        })
      ).quantidade,
    );
  return {
    unidade,
    camara,
    mussarela,
    tomate,
    saldo,
    quemConta: ctx(["estoque.ver", "estoque.contar"]),
    gerente: ctx(["estoque.ver", "estoque.contar", "estoque.custos"]),
  };
}

test("a mesma perda enviada duas vezes baixa uma vez só", async () => {
  const c = await cenario();
  const perda = {
    insumoId: c.mussarela.id,
    localId: c.camara.id,
    tipo: "PERDA" as const,
    quantidade: 0.5,
    motivo: montarMotivo("Validade", "venceu ontem"),
    ocorridoEm: new Date(),
    chave: `perda-${randomUUID()}`,
  };

  const primeira = await registrarSaida(c.quemConta, perda);
  const segunda = await registrarSaida(c.quemConta, perda);
  assert.equal(primeira.repetida, false);
  assert.equal(segunda.repetida, true);
  assert.equal(await c.saldo(c.mussarela.id), "9.5");

  // O duplo toque de verdade: as duas chegam juntas.
  const outra = { ...perda, chave: `perda-${randomUUID()}`, quantidade: 1 };
  const juntas = await Promise.all([
    registrarSaida(c.quemConta, outra),
    registrarSaida(c.quemConta, outra),
    registrarSaida(c.quemConta, outra),
  ]);
  assert.equal(juntas.filter((r) => !r.repetida).length, 1);
  assert.equal(await c.saldo(c.mussarela.id), "8.5");
  assert.equal(
    await db.movimentoEstoque.count({ where: { unidadeId: c.unidade.id } }),
    2,
  );

  const movimento = await db.movimentoEstoque.findFirstOrThrow({
    where: { unidadeId: c.unidade.id },
    orderBy: { criadoEm: "asc" },
  });
  assert.equal(movimento.motivo, "Validade: venceu ontem");
  assert.equal(String(movimento.custoUnitario), "34", "custo congelado");
});

test("sem chave, a saída continua como sempre foi", async () => {
  const c = await cenario();
  const saida = {
    insumoId: c.mussarela.id,
    localId: c.camara.id,
    tipo: "QUEBRA" as const,
    quantidade: 1,
    motivo: null,
    ocorridoEm: new Date(),
  };
  await registrarSaida(c.quemConta, saida);
  await registrarSaida(c.quemConta, saida);
  assert.equal(await c.saldo(c.mussarela.id), "8");
});

test("o resumo soma em centavos, e o filtro por insumo mostra só o dele", async () => {
  const c = await cenario();
  const agora = new Date();
  const perda = (
    insumoId: string,
    quantidade: number,
    tipo: "PERDA" | "QUEBRA",
    motivo: string,
  ) =>
    registrarSaida(c.quemConta, {
      insumoId,
      localId: c.camara.id,
      tipo,
      quantidade,
      motivo,
      ocorridoEm: agora,
      chave: `perda-${randomUUID()}`,
    });

  await perda(c.mussarela.id, 0.5, "PERDA", "Validade");
  await perda(c.mussarela.id, 0.25, "PERDA", "Validade: lote antigo");
  await perda(c.tomate.id, 2, "QUEBRA", "Queda ou acidente");

  const de = new Date(agora.getTime() - 60_000);
  const ate = new Date(agora.getTime() + 60_000);

  // Quem só conta não vê dinheiro.
  await assert.rejects(resumoDePerdas(c.quemConta, de, ate), /permissão/i);

  const resumo = await resumoDePerdas(c.gerente, de, ate);
  // 0,5 × 34 + 0,25 × 34 + 2 × 6 = 17,00 + 8,50 + 12,00
  assert.equal(resumo.totalCentavos, 3_750);
  assert.equal(resumo.registros, 3);
  assert.deepEqual(
    resumo.porMotivo.map((g) => [g.rotulo, g.centavos]),
    [
      ["Validade", 2_550],
      ["Queda ou acidente", 1_200],
    ],
  );
  assert.deepEqual(
    resumo.porProduto.map((g) => [g.rotulo, g.milesimos]),
    [
      ["Mussarela", 750],
      ["Tomate", 2_000],
    ],
  );
  assert.equal(resumo.porLugar[0].rotulo, "Câmara fria");
  assert.equal(resumo.porDia.length, 1);

  const doTomate = await listarMovimentos(c.gerente, {
    insumoId: c.tomate.id,
  });
  assert.equal(doTomate.length, 1);
  assert.equal(doTomate[0].insumo, "Tomate");
});
