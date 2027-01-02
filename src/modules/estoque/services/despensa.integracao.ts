import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { listarDespensa } from "./despensa";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

async function cenario() {
  const org = await db.organizacao.create({
    data: { nome: "Despensa fictícia", slug: randomUUID() },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: { nome: "Pessoa", email: `${randomUUID()}@example.test` },
  });
  const camara = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Câmara fria" },
  });
  const insumo = async (nome: string, minimo: string, saldo: string | null) => {
    const i = await db.insumo.create({
      data: {
        organizacaoId: org.id,
        nome,
        unidadeMedida: "KG",
        custoMedio: "34.56",
        custoUltimo: "35.67",
        estoqueMinimo: minimo,
      },
    });
    if (saldo !== null) {
      await db.posicaoEstoque.create({
        data: {
          unidadeId: unidade.id,
          localId: camara.id,
          insumoId: i.id,
          quantidade: saldo,
        },
      });
    }
  };
  // Saldos que não aparecem em mais nenhum lugar do JSON.
  await insumo("Mussarela", "20", "7.313");
  await insumo("Calabresa", "5", "8.717");
  await insumo("Azeitona", "2", null);

  const com = (...permissoes: string[]): ContextoSessao => ({
    organizacao: org,
    usuario: { ...usuario, avatarUrl: null },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    permissoes: new Set(permissoes),
    ehDiretor: permissoes.includes("*"),
    podeVerRedeInteira: false,
  });
  return { com };
}

const situacoes = (d: Awaited<ReturnType<typeof listarDespensa>>) =>
  Object.fromEntries(d.itens.map((i) => [i.nome, i.situacao]));

test("quem conta e não confere vê o que falta, e não o saldo nem o custo", async () => {
  const { com } = await cenario();
  const d = await listarDespensa(com("estoque.ver", "estoque.contar"));

  assert.equal(d.saldoVisivel, false);
  assert.deepEqual(situacoes(d), {
    Mussarela: "repor",
    Calabresa: "saudavel",
    Azeitona: "nunca-contado",
  });
  assert.equal(d.aRepor, 1);

  const json = JSON.stringify(d);
  // 12.687 é 20 − 7.313: com o mínimo à vista, entregaria o saldo.
  for (const segredo of ["7.313", "8.717", "12.687", "34.56", "35.67"]) {
    assert.ok(!json.includes(segredo), `${segredo} não pode sair do servidor`);
  }
  assert.equal(d.valorTotal, null);
});

test("quem confere vê o saldo; quem só vê o estoque também; custo, só com a permissão", async () => {
  const { com } = await cenario();
  for (const contexto of [
    com("estoque.ver", "estoque.contar", "estoque.conferir"),
    com("estoque.ver"),
  ]) {
    const d = await listarDespensa(contexto);
    const mussarela = d.itens.find((i) => i.nome === "Mussarela")!;
    assert.equal(d.saldoVisivel, true);
    assert.equal(mussarela.disponivel, 7.313);
    assert.equal(mussarela.sugestao, 12.687);
    assert.equal(mussarela.porLocal[0].quantidade, 7.313);
    assert.equal(mussarela.custoMedio, null);
    assert.equal(mussarela.valor, null);
  }

  const diretor = await listarDespensa(com("*"));
  const mussarela = diretor.itens.find((i) => i.nome === "Mussarela")!;
  assert.equal(mussarela.custoMedio, 34.56);
  assert.equal(mussarela.valor, 252.74);
  // 7,313 × 34,56 + 8,717 × 34,56, arredondado por linha.
  assert.equal(Math.round(diretor.valorTotal! * 100), 55_400);
});
