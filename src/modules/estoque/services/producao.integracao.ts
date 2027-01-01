import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  emCentavos,
  emCustoExato,
  emMilesimos,
  valorDaQuantidade,
} from "@/lib/exato";
import { db } from "@/server/db";

import { obterFolha } from "./folha";
import { criarContagem } from "./contagens";
import { resumoDePerdas } from "./movimentos";
import {
  estornarProducao,
  listarProducoes,
  obterProducao,
  registrarProducao,
  type DadosDaNovaProducao,
} from "./producao";

/**
 * A PRODUÇÃO, contra um banco de verdade.
 *
 * A conta tem os seus testes em `schemas/producao.test.ts`. Aqui está o que
 * só o banco prova: saldo e custo mudando juntos, a mesma requisição duas
 * vezes, o estorno, e que "porção" é apresentação — não um terceiro saldo.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
assert.ok(
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname.includes("_test"),
  "Somente banco local exclusivo de testes.",
);
after(() => db.$disconnect());

async function cenario() {
  const tag = randomUUID();
  const org = await db.organizacao.create({
    data: { nome: "Produção fictícia", slug: tag },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja A", codigo: "A" },
  });
  const pessoa = async (nome: string, permissoes: string[]) => {
    const usuario = await db.usuario.create({
      data: { nome, email: `${randomUUID()}@example.test` },
    });
    const ctx: ContextoSessao = {
      organizacao: org,
      usuario: { ...usuario, avatarUrl: null },
      unidadeAtiva: unidade,
      unidadesVisiveis: [unidade],
      permissoes: new Set(permissoes),
      ehDiretor: permissoes.includes("*"),
      podeVerRedeInteira: false,
    };
    return ctx;
  };
  const cozinheiro = await pessoa("Cozinheiro", [
    "estoque.ver",
    "estoque.contar",
  ]);
  const gerente = await pessoa("Gerente", [
    "estoque.ver",
    "estoque.contar",
    "estoque.conferir",
    "estoque.custos",
  ]);
  const visitante = await pessoa("Visitante", ["estoque.ver"]);

  const cozinha = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Cozinha" },
  });

  const insumo = async (
    nome: string,
    unidadeMedida: "KG" | "UN",
    custo: string,
    saldo: string | null,
  ) => {
    const i = await db.insumo.create({
      data: { organizacaoId: org.id, nome, unidadeMedida, custoMedio: custo },
    });
    if (saldo !== null) {
      await db.posicaoEstoque.create({
        data: {
          unidadeId: unidade.id,
          localId: cozinha.id,
          insumoId: i.id,
          quantidade: saldo,
        },
      });
    }
    return i;
  };
  const crua = await insumo("Carne de sol crua", "KG", "40", "25");
  const preparada = await insumo("Carne de sol preparada", "KG", "0", null);
  const coxao = await insumo("Coxão mole", "KG", "38.9", "12");
  const bife = await insumo("Bife", "KG", "0", null);
  const isca = await insumo("Isca", "KG", "0", null);
  const apara = await insumo("Apara", "KG", "0", null);

  const saldo = async (insumoId: string) => {
    const p = await db.posicaoEstoque.findUnique({
      where: { localId_insumoId: { localId: cozinha.id, insumoId } },
    });
    return p ? String(p.quantidade) : null;
  };
  const custo = async (insumoId: string) =>
    String(
      (await db.insumo.findUniqueOrThrow({ where: { id: insumoId } }))
        .custoMedio,
    );

  /** Quanto vale tudo o que está nas prateleiras, em centavos. */
  const valorDoEstoque = async () => {
    const posicoes = await db.posicaoEstoque.findMany({
      where: { unidadeId: unidade.id },
      include: { insumo: { select: { custoMedio: true } } },
    });
    return posicoes.reduce(
      (s, p) =>
        s +
        valorDaQuantidade(
          emMilesimos(p.quantidade),
          emCustoExato(p.insumo.custoMedio),
        ),
      0,
    );
  };

  const producao = (
    extra: Partial<DadosDaNovaProducao> = {},
  ): DadosDaNovaProducao => ({
    chave: `lote-${randomUUID()}`,
    localId: cozinha.id,
    ocorridaEm: null,
    descricao: null,
    observacao: null,
    rendimentoEsperadoBps: null,
    criterio: "POR_QUANTIDADE",
    entradas: [{ insumoId: crua.id, milesimos: 10_000, perdaMilesimos: 0 }],
    saidas: [{ insumoId: preparada.id, milesimos: 5_800 }],
    ...extra,
  });

  const movimentos = (tipo?: string) =>
    db.movimentoEstoque.findMany({
      where: {
        unidadeId: unidade.id,
        ...(tipo ? { tipo: tipo as never } : {}),
      },
      orderBy: { criadoEm: "asc" },
    });

  return {
    org,
    unidade,
    cozinheiro,
    gerente,
    visitante,
    cozinha,
    crua,
    preparada,
    coxao,
    bife,
    isca,
    apara,
    saldo,
    custo,
    valorDoEstoque,
    producao,
    movimentos,
  };
}

// ---------------------------------------------------------------------------

test("produção com perda de rendimento: 10 kg crua viram 5,8 kg a R$ 68,97", async () => {
  const c = await cenario();
  const antes = await c.valorDoEstoque();

  const r = await registrarProducao(
    c.cozinheiro,
    c.producao({ rendimentoEsperadoBps: 6000, descricao: "Carne de sol" }),
  );
  assert.equal(r.repetida, false);
  assert.deepEqual(r.alemDoSaldo, []);

  assert.equal(await c.saldo(c.crua.id), "15");
  assert.equal(await c.saldo(c.preparada.id), "5.8");
  assert.equal(await c.custo(c.preparada.id), "68.9655");
  assert.equal(await c.custo(c.crua.id), "40", "o custo do cru não muda");

  // O que encolheu na panela NÃO é perda: o custo inteiro foi para o preparado.
  assert.equal(await c.valorDoEstoque(), antes);
  assert.equal((await c.movimentos("PERDA")).length, 0);

  const consumo = await c.movimentos("PRODUCAO_CONSUMO");
  const entrada = await c.movimentos("PRODUCAO_ENTRADA");
  assert.equal(consumo.length, 1);
  assert.equal(String(consumo[0].quantidade), "10");
  assert.equal(String(consumo[0].custoUnitario), "40");
  assert.equal(entrada.length, 1);
  assert.equal(String(entrada[0].custoUnitario), "68.9655");
  assert.equal(consumo[0].producaoId, r.id);

  const lida = await obterProducao(c.gerente, r.id);
  assert.ok(lida);
  assert.equal(lida.rendimentoBps, 5800);
  assert.equal(lida.desvioBps, -200);
  assert.equal(lida.custoTotalCentavos, 40_000);
  assert.equal(lida.saidas[0].custoUnitarioExato, 689_655);
  assert.equal(lida.registradaPor, "Cozinheiro");

  // Quem não vê dinheiro não recebe dinheiro — nem escondido no JSON.
  const semCusto = await obterProducao(c.cozinheiro, r.id);
  assert.equal(semCusto?.custoTotalCentavos, null);
  assert.equal(semCusto?.saidas[0].custoUnitarioExato, null);
  assert.equal(semCusto?.entradas[0].custoCentavos, null);
  assert.equal(semCusto?.rendimentoBps, 5800, "o rendimento ele vê");

  const auditoria = await db.auditoria.count({
    where: { entidade: "Producao", entidadeId: r.id, acao: "CRIOU" },
  });
  assert.equal(auditoria, 1);
});

test("perda extraordinária sai do custo do produto e vira perda à vista", async () => {
  const c = await cenario();
  const antes = await c.valorDoEstoque();

  const r = await registrarProducao(
    c.cozinheiro,
    c.producao({
      descricao: "Carne de sol",
      entradas: [
        { insumoId: c.crua.id, milesimos: 10_000, perdaMilesimos: 1_000 },
      ],
    }),
  );

  assert.equal(
    await c.saldo(c.crua.id),
    "15",
    "os 10 kg saíram, perda incluída",
  );
  assert.equal(await c.saldo(c.preparada.id), "5.8");
  // R$ 360 ÷ 5,8 kg
  assert.equal(await c.custo(c.preparada.id), "62.069");

  const perdas = await c.movimentos("PERDA");
  assert.equal(perdas.length, 1);
  assert.equal(String(perdas[0].quantidade), "1");
  assert.equal(String(perdas[0].custoUnitario), "40");
  assert.equal(perdas[0].producaoId, r.id);
  assert.match(perdas[0].motivo ?? "", /^Perda extraordinária na produção: /);

  const consumo = await c.movimentos("PRODUCAO_CONSUMO");
  assert.equal(String(consumo[0].quantidade), "9");

  // Transformação sem duplicar custo: antes = depois + perda extraordinária.
  assert.equal(antes, (await c.valorDoEstoque()) + 4_000);

  const lida = await obterProducao(c.gerente, r.id);
  assert.equal(lida?.custoDosInsumosCentavos, 40_000);
  assert.equal(lida?.custoDaPerdaCentavos, 4_000);
  assert.equal(lida?.custoTotalCentavos, 36_000);
  assert.equal(lida?.entradas[0].milesimos, 10_000);
  assert.equal(lida?.entradas[0].perdaMilesimos, 1_000);

  // E a perda aparece no resumo de perdas, com o valor dela.
  const resumo = await resumoDePerdas(
    c.gerente,
    new Date(Date.now() - 3_600_000),
    new Date(Date.now() + 3_600_000),
  );
  assert.equal(resumo.totalCentavos, 4_000);
});

test("várias saídas: um registro por saída, custo fechando no centavo", async () => {
  const c = await cenario();
  const antes = await c.valorDoEstoque();

  const r = await registrarProducao(
    c.cozinheiro,
    c.producao({
      entradas: [
        { insumoId: c.coxao.id, milesimos: 10_000, perdaMilesimos: 0 },
      ],
      saidas: [
        { insumoId: c.bife.id, milesimos: 6_200 },
        { insumoId: c.isca.id, milesimos: 2_100 },
        { insumoId: c.apara.id, milesimos: 900 },
      ],
    }),
  );

  const registros = await db.producao.findMany({
    where: { unidadeId: c.unidade.id },
    orderBy: { chave: "asc" },
  });
  assert.equal(registros.length, 3);
  assert.deepEqual(
    registros.map((x) => x.chave),
    [`${r.lote}#1`, `${r.lote}#2`, `${r.lote}#3`],
  );
  assert.equal(
    registros.reduce((s, x) => s + emCentavos(x.custoTotal), 0),
    38_900,
    "R$ 389,00 repartidos sem sobrar nem faltar centavo",
  );
  assert.deepEqual(
    registros.map((x) => emCentavos(x.custoTotal)),
    [26_216, 8_879, 3_805],
  );

  // Um consumo só — a produção consome uma vez, não uma vez por saída.
  assert.equal((await c.movimentos("PRODUCAO_CONSUMO")).length, 1);
  assert.equal((await c.movimentos("PRODUCAO_ENTRADA")).length, 3);
  assert.equal(await c.saldo(c.coxao.id), "2");
  assert.equal(await c.saldo(c.bife.id), "6.2");

  // O valor do estoque só muda pelo arredondamento do custo unitário em 4
  // casas (menos de um centavo por saída).
  assert.ok(Math.abs((await c.valorDoEstoque()) - antes) <= 3);

  // Na lista, as três saídas voltam a ser UMA produção.
  const lista = await listarProducoes(c.gerente);
  assert.equal(lista.length, 1);
  assert.equal(lista[0].saidas.length, 3);
  assert.deepEqual(
    lista[0].saidas.map((s) => s.nome),
    ["Bife", "Isca", "Apara"],
  );
  assert.equal(lista[0].rendimentoBps, 9200);
  assert.equal(lista[0].custoTotalCentavos, 38_900);
});

test("por peso informado: apara sem custo não mexe na média dela", async () => {
  const c = await cenario();
  await db.insumo.update({
    where: { id: c.apara.id },
    data: { custoMedio: "5" },
  });

  await registrarProducao(
    c.cozinheiro,
    c.producao({
      criterio: "POR_PESO",
      entradas: [
        { insumoId: c.coxao.id, milesimos: 10_000, perdaMilesimos: 0 },
      ],
      saidas: [
        { insumoId: c.bife.id, milesimos: 6_000, peso: 80 },
        { insumoId: c.isca.id, milesimos: 2_000, peso: 20 },
        { insumoId: c.apara.id, milesimos: 1_000, peso: 0 },
      ],
    }),
  );

  // 389 × 80% ÷ 6 kg e 389 × 20% ÷ 2 kg
  assert.equal(await c.custo(c.bife.id), "51.8667");
  assert.equal(await c.custo(c.isca.id), "38.9");
  assert.equal(await c.custo(c.apara.id), "5", "custo zero não dilui a média");
  assert.equal(await c.saldo(c.apara.id), "1");
});

test("a segunda produção entra na média ponderada, como a nota", async () => {
  const c = await cenario();
  await registrarProducao(c.cozinheiro, c.producao());
  // Segunda panela rendeu mais: 5 kg crua → 4 kg (R$ 50/kg).
  await registrarProducao(
    c.cozinheiro,
    c.producao({
      entradas: [{ insumoId: c.crua.id, milesimos: 5_000, perdaMilesimos: 0 }],
      saidas: [{ insumoId: c.preparada.id, milesimos: 4_000 }],
    }),
  );

  // (5,8 × 68,9655 + 4 × 50) ÷ 9,8 = 61,2245
  assert.equal(await c.custo(c.preparada.id), "61.2245");
  assert.equal(await c.saldo(c.preparada.id), "9.8");
  const preparada = await db.insumo.findUniqueOrThrow({
    where: { id: c.preparada.id },
  });
  assert.equal(String(preparada.custoUltimo), "50");
});

test("requisição repetida não baixa em dobro — nem em sequência, nem ao mesmo tempo", async () => {
  const c = await cenario();
  const dados = c.producao();

  const primeira = await registrarProducao(c.cozinheiro, dados);
  const segunda = await registrarProducao(c.cozinheiro, dados);
  assert.equal(segunda.repetida, true);
  assert.equal(segunda.id, primeira.id);
  assert.equal(await c.saldo(c.crua.id), "15");
  assert.equal(await c.saldo(c.preparada.id), "5.8");

  // Duplo clique de verdade: as duas chegam juntas.
  const outra = c.producao();
  const [a, b] = await Promise.all([
    registrarProducao(c.cozinheiro, outra),
    registrarProducao(c.cozinheiro, outra),
  ]);
  assert.equal(a.id, b.id);
  assert.equal([a, b].filter((x) => x.repetida).length, 1);
  assert.equal(await c.saldo(c.crua.id), "5");
  assert.equal(await c.saldo(c.preparada.id), "11.6");
  assert.equal((await c.movimentos("PRODUCAO_CONSUMO")).length, 2);
  assert.equal(
    await db.producao.count({ where: { unidadeId: c.unidade.id } }),
    2,
  );
});

test("estorno devolve saldos e custo, sem apagar nada, e é idempotente", async () => {
  const c = await cenario();
  const antes = await c.valorDoEstoque();

  const r = await registrarProducao(
    c.cozinheiro,
    c.producao({
      entradas: [
        { insumoId: c.crua.id, milesimos: 10_000, perdaMilesimos: 1_000 },
      ],
    }),
  );

  // Quem só conta não estorna.
  await assert.rejects(
    estornarProducao(c.cozinheiro, r.id, "lancei errado"),
    /permissão/i,
  );
  await assert.rejects(estornarProducao(c.gerente, r.id, " "), /por que/);

  const feito = await estornarProducao(c.gerente, r.id, "Lançada em dobro");
  assert.equal(feito.repetida, false);

  assert.equal(await c.saldo(c.crua.id), "25");
  assert.equal(await c.saldo(c.preparada.id), "0");
  assert.equal(await c.custo(c.crua.id), "40");
  assert.equal(await c.valorDoEstoque(), antes);

  // Nada apagado: os três movimentos originais e os três inversos.
  const todos = await c.movimentos();
  assert.equal(todos.length, 6);
  assert.deepEqual(todos.map((m) => `${m.tipo} ${m.quantidade}`).sort(), [
    "PERDA -1",
    "PERDA 1",
    "PRODUCAO_CONSUMO 5.8",
    "PRODUCAO_CONSUMO 9",
    "PRODUCAO_ENTRADA 5.8",
    "PRODUCAO_ENTRADA 9",
  ]);

  // A perda estornada some do resumo de perdas.
  const resumo = await resumoDePerdas(
    c.gerente,
    new Date(Date.now() - 3_600_000),
    new Date(Date.now() + 3_600_000),
  );
  assert.equal(resumo.totalCentavos, 0);

  const lida = await obterProducao(c.gerente, r.id);
  assert.equal(lida?.status, "ESTORNADA");
  assert.equal(lida?.motivoEstorno, "Lançada em dobro");
  // A produção continua descrita pelos movimentos ORIGINAIS.
  assert.equal(lida?.entradas[0].milesimos, 10_000);
  assert.equal(lida?.saidas[0].milesimos, 5_800);

  const denovo = await estornarProducao(c.gerente, r.id, "Lançada em dobro");
  assert.equal(denovo.repetida, true);
  assert.equal((await c.movimentos()).length, 6);
  assert.equal(await c.saldo(c.crua.id), "25");
});

test("estorno com o preparado já misturado a outra produção tira só a parte dele da média", async () => {
  const c = await cenario();
  const primeira = await registrarProducao(c.cozinheiro, c.producao());
  await registrarProducao(
    c.cozinheiro,
    c.producao({
      entradas: [{ insumoId: c.crua.id, milesimos: 5_000, perdaMilesimos: 0 }],
      saidas: [{ insumoId: c.preparada.id, milesimos: 4_000 }],
    }),
  );
  assert.equal(await c.custo(c.preparada.id), "61.2245");

  await estornarProducao(c.gerente, primeira.id, "Panela errada");

  // Sobra a segunda panela: 4 kg a R$ 50.
  assert.equal(await c.saldo(c.preparada.id), "4");
  assert.ok(
    Math.abs(emCustoExato(await c.custo(c.preparada.id)) - 500_000) <= 2,
    "a média volta a ser a da produção que ficou",
  );
});

test("permissão e escopo são conferidos no servidor", async () => {
  const c = await cenario();
  const outra = await cenario();

  await assert.rejects(
    registrarProducao(c.visitante, c.producao()),
    /permissão/i,
  );
  // Insumo de outra organização.
  await assert.rejects(
    registrarProducao(
      c.cozinheiro,
      c.producao({
        saidas: [{ insumoId: outra.preparada.id, milesimos: 5_800 }],
      }),
    ),
    /Insumo não encontrado/,
  );
  // Lugar de outra unidade.
  await assert.rejects(
    registrarProducao(c.cozinheiro, c.producao({ localId: outra.cozinha.id })),
    /Lugar não encontrado/,
  );
  // Sem saída não é produção.
  await assert.rejects(
    registrarProducao(c.cozinheiro, c.producao({ saidas: [] })),
    /rendeu/,
  );
  assert.equal(await c.saldo(c.crua.id), "25", "nada foi baixado");
  assert.equal((await c.movimentos()).length, 0);

  // A produção de uma unidade não é lida por outra organização.
  const r = await registrarProducao(c.cozinheiro, c.producao());
  assert.equal(await obterProducao(outra.gerente, r.id), null);
  await assert.rejects(
    estornarProducao(outra.gerente, r.id, "não é minha"),
    /não encontrada/,
  );
});

test("consumir além do saldo do lugar é avisado, não bloqueado", async () => {
  const c = await cenario();
  const r = await registrarProducao(
    c.cozinheiro,
    c.producao({
      entradas: [{ insumoId: c.crua.id, milesimos: 30_000, perdaMilesimos: 0 }],
      saidas: [{ insumoId: c.preparada.id, milesimos: 17_000 }],
    }),
  );
  assert.deepEqual(r.alemDoSaldo, ["Carne de sol crua"]);
  assert.equal(await c.saldo(c.crua.id), "-5");
});

test("cru → preparado → porções: a porção é apresentação, não um terceiro saldo", async () => {
  const c = await cenario();
  await registrarProducao(c.cozinheiro, c.producao());

  // "Porção 80 g" é uma APRESENTAÇÃO do preparado, não outro insumo.
  await db.embalagemCompra.create({
    data: {
      insumoId: c.preparada.id,
      nome: "Porção 80 g",
      fator: "0.08",
      usoNaCompra: false,
      usoNaContagem: true,
    },
  });

  // Dois insumos, duas posições — nenhuma terceira linha para "porcionado".
  const posicoes = await db.posicaoEstoque.findMany({
    where: {
      unidadeId: c.unidade.id,
      insumoId: { in: [c.crua.id, c.preparada.id] },
    },
  });
  assert.equal(posicoes.length, 2);
  assert.equal(
    await db.insumo.count({
      where: { organizacaoId: c.org.id, nome: { contains: "Carne de sol" } },
    }),
    2,
  );

  // Na folha de contagem o preparado aparece UMA vez, com a porção como
  // forma de contar — e o saldo continua em quilos.
  const contagem = await criarContagem(c.cozinheiro, {
    referencia: new Date(),
    descricao: "",
    categorias: [],
    localId: c.cozinha.id,
  });
  const folha = await obterFolha(c.cozinheiro, contagem.id);
  const linhas = folha!.itens.filter((i) => i.insumoId === c.preparada.id);
  assert.equal(linhas.length, 1);
  assert.ok(
    linhas[0].apresentacoes.some((a) => a.rotulo === "Porção 80 g"),
    "a porção é uma das formas de contar o preparado",
  );
  assert.equal(await c.saldo(c.preparada.id), "5.8");
});
