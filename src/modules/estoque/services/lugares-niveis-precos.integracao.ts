import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { obterInsumoComApresentacoes } from "./apresentacoes";
import {
  definirLugarAtivo,
  listarLugares,
  moverLugar,
  salvarLugar,
} from "./lugares";
import { faixaDoInsumo, niveisDaLoja, salvarEstoqueMaximo } from "./niveis";
import { adicionarItem, cancelarNota, criarNota, lancarNota } from "./notas";
import { comprasDoInsumo, variacoesDePreco } from "./precos";
import {
  parametrosDeCompraDoInsumo,
  salvarParametrosDeCompra,
} from "./sugestao-de-compra";

/**
 * LUGARES, NÍVEIS E PREÇOS — contra um banco de verdade.
 *
 * As contas têm testes ao lado de cada uma. Aqui está o que só o banco prova:
 * a permissão no servidor, o isolamento entre lojas e organizações, o saldo
 * que não sai para quem conta, e o que impede um lugar de sumir com saldo.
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
    data: { nome: "Suprimentos fictícios", slug: randomUUID() },
  });
  const loja = async (nome: string) =>
    db.unidade.create({
      data: { organizacaoId: org.id, nome, codigo: nome },
    });
  const a = await loja("Loja A");
  const b = await loja("Loja B");
  const pessoa = async (
    permissoes: string[],
    unidade = a,
    organizacao = org,
  ): Promise<ContextoSessao> => {
    const usuario = await db.usuario.create({
      data: { nome: "Pessoa", email: `${randomUUID()}@example.test` },
    });
    return {
      organizacao,
      usuario: { ...usuario, avatarUrl: null },
      unidadeAtiva: unidade,
      unidadesVisiveis: [unidade],
      permissoes: new Set(permissoes),
      ehDiretor: false,
      podeVerRedeInteira: false,
    };
  };
  const dono = await pessoa([
    "estoque.ver",
    "estoque.contar",
    "estoque.conferir",
    "estoque.lancar",
    "estoque.custos",
  ]);
  const cozinha = await pessoa(["estoque.ver", "estoque.contar"]);
  const daLojaB = await pessoa(
    ["estoque.ver", "estoque.lancar", "estoque.custos"],
    b,
  );
  const camara = await salvarLugar(dono, { id: null, nome: "Câmara fria" });
  const insumo = async (
    nome: string,
    saldo: string | null,
    extra: { minimo?: string; medio?: string; ultimo?: string } = {},
  ) => {
    const i = await db.insumo.create({
      data: {
        organizacaoId: org.id,
        nome,
        unidadeMedida: "KG",
        custoMedio: extra.medio ?? "30",
        custoUltimo: extra.ultimo ?? extra.medio ?? "30",
        estoqueMinimo: extra.minimo ?? "0",
      },
    });
    if (saldo !== null) {
      await db.posicaoEstoque.create({
        data: {
          unidadeId: a.id,
          localId: camara.id,
          insumoId: i.id,
          quantidade: saldo,
        },
      });
    }
    return i;
  };
  return { org, a, b, pessoa, dono, cozinha, daLojaB, camara, insumo };
}

// ------------------------------------------------------------------ lugares

test("lugares: cria no fim do caminho, recusa nome repetido e muda a ordem", async () => {
  const c = await cenario();
  const seco = await salvarLugar(c.dono, { id: null, nome: "Estoque  seco" });
  await salvarLugar(c.dono, { id: null, nome: "Balcão" });
  await assert.rejects(
    salvarLugar(c.dono, { id: null, nome: " câmara FRIA " }),
    /já tem um lugar/,
  );

  const nomes = async () => (await listarLugares(c.dono)).map((l) => l.nome);
  assert.deepEqual(await nomes(), ["Câmara fria", "Estoque seco", "Balcão"]);

  await moverLugar(c.dono, seco.id, "subir");
  assert.deepEqual(await nomes(), ["Estoque seco", "Câmara fria", "Balcão"]);
  await moverLugar(c.dono, seco.id, "subir");
  assert.deepEqual(await nomes(), ["Estoque seco", "Câmara fria", "Balcão"]);

  await salvarLugar(c.dono, { id: seco.id, nome: "Depósito" });
  assert.equal((await nomes())[0], "Depósito");
});

test("lugares antigos, todos com ordem zero, também mudam de posição", async () => {
  const c = await cenario();
  const b = await salvarLugar(c.dono, { id: null, nome: "Bar" });
  await db.localEstoque.updateMany({
    where: { unidadeId: c.a.id },
    data: { ordem: 0 },
  });
  // Empate: ordem alfabética, Bar antes de Câmara fria.
  await moverLugar(c.dono, b.id, "descer");
  assert.deepEqual(
    (await listarLugares(c.dono)).map((l) => l.nome),
    ["Câmara fria", "Bar"],
  );
});

test("lugar só é desativado vazio, sem rotina, sem contagem, sem caixa, e nunca o último", async () => {
  const c = await cenario();
  await assert.rejects(
    definirLugarAtivo(c.dono, c.camara.id, false),
    /pelo menos um lugar/,
  );
  const balcao = await salvarLugar(c.dono, { id: null, nome: "Balcão" });
  const queijo = await c.insumo("Mussarela", "4");

  await assert.rejects(
    definirLugarAtivo(c.dono, c.camara.id, false),
    /ainda tem 1 insumo com saldo/,
  );
  await db.posicaoEstoque.updateMany({
    where: { insumoId: queijo.id },
    data: { quantidade: 0 },
  });

  const rotina = await db.rotinaDeContagem.create({
    data: {
      unidadeId: c.a.id,
      localId: c.camara.id,
      nome: "Diária",
      recorrencia: "DIARIA",
    },
  });
  await assert.rejects(definirLugarAtivo(c.dono, c.camara.id, false), /rotina/);
  await db.rotinaDeContagem.update({
    where: { id: rotina.id },
    data: { ativo: false },
  });

  const contagem = await db.contagem.create({
    data: {
      unidadeId: c.a.id,
      localId: c.camara.id,
      referencia: new Date(),
      status: "ENVIADA",
    },
  });
  await assert.rejects(
    definirLugarAtivo(c.dono, c.camara.id, false),
    /contagem em andamento/,
  );
  await db.contagem.update({
    where: { id: contagem.id },
    data: { status: "CANCELADA" },
  });

  const caixa = await db.pdvCaixa.create({
    data: {
      organizacaoId: c.org.id,
      unidadeId: c.a.id,
      localEstoqueId: c.camara.id,
      abertoPorId: c.dono.usuario.id,
      operador: "Fictício",
      saldoInicialCentavos: 0,
    },
  });
  await assert.rejects(
    definirLugarAtivo(c.dono, c.camara.id, false),
    /caixa aberto/,
  );
  await db.pdvCaixa.update({
    where: { id: caixa.id },
    data: { fechadoEm: new Date() },
  });

  await definirLugarAtivo(c.dono, c.camara.id, false);
  const lugares = await listarLugares(c.dono);
  assert.deepEqual(
    lugares.map((l) => [l.id, l.ativo]),
    [
      [balcao.id, true],
      [c.camara.id, false],
    ],
  );
  await assert.rejects(
    salvarLugar(c.dono, { id: null, nome: "Câmara fria" }),
    /Reative-o/,
  );
  await definirLugarAtivo(c.dono, c.camara.id, true);
  assert.equal((await listarLugares(c.dono)).filter((l) => l.ativo).length, 2);
  assert.ok(
    (await db.auditoria.count({
      where: { entidade: "LocalEstoque", entidadeId: c.camara.id },
    })) >= 3,
  );
});

test("dois pedidos juntos não deixam a loja sem lugar nenhum", async () => {
  const c = await cenario();
  const balcao = await salvarLugar(c.dono, { id: null, nome: "Balcão" });
  await Promise.allSettled([
    definirLugarAtivo(c.dono, c.camara.id, false),
    definirLugarAtivo(c.dono, balcao.id, false),
  ]);
  assert.equal((await listarLugares(c.dono)).filter((l) => l.ativo).length, 1);
});

test("lugares: a cozinha vê e não altera; outra loja não enxerga nem mexe", async () => {
  const c = await cenario();
  assert.equal((await listarLugares(c.cozinha)).length, 1);
  await assert.rejects(salvarLugar(c.cozinha, { id: null, nome: "Bar" }));
  await assert.rejects(moverLugar(c.cozinha, c.camara.id, "subir"));
  await assert.rejects(definirLugarAtivo(c.cozinha, c.camara.id, false));

  assert.deepEqual(await listarLugares(c.daLojaB), []);
  await assert.rejects(
    salvarLugar(c.daLojaB, { id: c.camara.id, nome: "Invadido" }),
    /não encontrado/,
  );
  await assert.rejects(
    definirLugarAtivo(c.daLojaB, c.camara.id, false),
    /não encontrado/,
  );
});

// ------------------------------------------------------------------- níveis

test("níveis: crítico, baixo, excesso e o dinheiro de cada um", async () => {
  const c = await cenario();
  await c.insumo("Calabresa", "2", { minimo: "10", medio: "20", ultimo: "25" });
  await c.insumo("Farinha", "8", { minimo: "10", medio: "4" });
  const azeite = await c.insumo("Azeite", "15", { minimo: "2", medio: "50" });
  await c.insumo("Orégano", null, { minimo: "1" });
  await c.insumo("Sal", "3");
  await c.insumo("Fermento", "0", { minimo: "1", medio: "0" });
  await salvarEstoqueMaximo(c.dono, azeite.id, "12,5");

  const r = await niveisDaLoja(c.dono);
  const nivel = Object.fromEntries(r.linhas.map((l) => [l.nome, l.nivel]));
  assert.deepEqual(nivel, {
    Calabresa: "CRITICO",
    Fermento: "CRITICO",
    Farinha: "BAIXO",
    Azeite: "EXCESSO",
    Orégano: "SEM_SALDO",
    Sal: "SEM_REGRA",
  });
  // 8 kg de calabresa pelo último preço (R$ 25) + 2 kg de farinha a R$ 4.
  // O fermento não tem custo: fica fora da soma, e a tela diz isso.
  assert.deepEqual(r.dinheiro, {
    reporCentavos: 20_000 + 800,
    reporSemCusto: 1,
    excessoCentavos: 12_500,
  });
});

test("níveis: a cozinha vê o nível, e nenhum número que revele o saldo", async () => {
  const c = await cenario();
  const queijo = await c.insumo("Mussarela", "2", { minimo: "10" });
  const r = await niveisDaLoja(c.cozinha);
  assert.equal(r.saldoVisivel, false);
  assert.equal(r.dinheiro, null);
  assert.equal(r.linhas[0].nivel, "CRITICO");
  assert.equal(r.linhas[0].saldoMilesimos, null);
  assert.equal(r.linhas[0].faltaMilesimos, null);
  assert.equal(r.linhas[0].valorCentavos, null);

  const ficha = await obterInsumoComApresentacoes(c.cozinha, queijo.id);
  assert.equal(ficha?.lugares[0].milesimos, null);
  const doDono = await obterInsumoComApresentacoes(c.dono, queijo.id);
  assert.equal(doDono?.lugares[0].milesimos, 2_000);
});

test("máximo: é da loja, respeita o mínimo, e voltar o prazo ao padrão não o apaga", async () => {
  const c = await cenario();
  const queijo = await c.insumo("Mussarela", "5", { minimo: "10" });
  await assert.rejects(salvarEstoqueMaximo(c.cozinha, queijo.id, "20"));
  await assert.rejects(
    salvarEstoqueMaximo(c.dono, queijo.id, "9"),
    /menor que o mínimo/,
  );
  for (const ruim of ["abc", "-3", "0", "10,1234"]) {
    await assert.rejects(salvarEstoqueMaximo(c.dono, queijo.id, ruim));
  }

  await salvarEstoqueMaximo(c.dono, queijo.id, "20,5");
  await salvarParametrosDeCompra(c.dono, queijo.id, {
    prazoEntregaDias: 3,
    coberturaDias: null,
  });
  await salvarParametrosDeCompra(c.dono, queijo.id, {
    prazoEntregaDias: null,
    coberturaDias: null,
  });
  assert.equal(
    (await faixaDoInsumo(c.dono, queijo.id))?.maximoMilesimos,
    20_500,
  );
  assert.deepEqual(await parametrosDeCompraDoInsumo(c.dono, queijo.id), {
    prazoEntregaDias: null,
    coberturaDias: null,
  });
  assert.equal(
    (await faixaDoInsumo(c.daLojaB, queijo.id))?.maximoMilesimos,
    null,
  );

  await salvarEstoqueMaximo(c.dono, queijo.id, "");
  assert.equal((await faixaDoInsumo(c.dono, queijo.id))?.maximoMilesimos, null);
});

// ------------------------------------------------------------------- preços

test("preços: compara notas lançadas desta loja; rascunho, cancelada e outra loja ficam fora", async () => {
  const c = await cenario();
  const queijo = await c.insumo("Mussarela", "0");
  const farinha = await c.insumo("Farinha", "0");
  const agora = new Date("2027-01-02T12:00:00Z");
  let numero = 0;
  const nota = async (
    dia: string,
    insumoId: string,
    quantidade: number,
    valorTotal: number,
    fim: "lancar" | "rascunho" | "cancelar" = "lancar",
  ) => {
    const { id: notaId } = await criarNota(c.dono, {
      fornecedor: "Laticínio fictício",
      numero: String(++numero),
      serie: "1",
      recebidaEm: new Date(`${dia}T00:00:00Z`),
      localDestinoId: c.camara.id,
      observacao: "",
    });
    await adicionarItem(c.dono, notaId, {
      insumoId,
      quantidadeNota: quantidade,
      embalagemNome: undefined,
      fatorConversao: 1,
      valorTotal,
      salvarEmbalagem: false,
    });
    if (fim === "rascunho") return;
    await lancarNota(c.dono, notaId);
    if (fim === "cancelar") await cancelarNota(c.dono, notaId);
  };
  await nota("2026-11-01", queijo.id, 10, 380);
  await nota("2026-12-20", queijo.id, 20, 880);
  await nota("2026-12-28", queijo.id, 1, 999, "rascunho");
  await nota("2026-12-29", queijo.id, 1, 999, "cancelar");
  await nota("2026-12-21", farinha.id, 25, 100);

  const r = await variacoesDePreco(c.dono, { dias: 30, agora });
  assert.equal(r.linhas.length, 1);
  assert.equal(r.linhas[0].nome, "Mussarela");
  assert.equal(r.linhas[0].bps, 1_579);
  assert.equal(r.aMaisCentavos, 12_000);
  assert.equal(r.semComparacao, 1);

  const { compras } = await comprasDoInsumo(c.dono, queijo.id);
  assert.deepEqual(
    compras.map((x) => x.custoExato),
    [440_000, 380_000],
  );

  await assert.rejects(variacoesDePreco(c.cozinha, { dias: 30, agora }));
  await assert.rejects(comprasDoInsumo(c.cozinha, queijo.id));
  const outra = await variacoesDePreco(c.daLojaB, { dias: 30, agora });
  assert.equal(outra.linhas.length + outra.semComparacao, 0);
  assert.deepEqual((await comprasDoInsumo(c.daLojaB, queijo.id)).compras, []);
});
