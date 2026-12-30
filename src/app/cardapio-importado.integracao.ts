import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { lerArquivoDeCardapio } from "@/app/(shell)/pdv/catalogo/importar/arquivo";
import {
  conferirCardapio,
  importarCardapio,
} from "@/app/(shell)/pdv/catalogo/importar/importar";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  abrirCaixa,
  carregarPdv,
  finalizarVenda,
} from "@/modules/pdv/services/pdv";
import { obterPreparacaoPdv } from "@/modules/pdv/services/preparacao";
import { db } from "@/server/db";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");
after(async () => db.$disconnect());

async function contexto() {
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: `importa-test-${randomUUID()}` },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja fictícia", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Operador fictício",
      email: `${randomUUID()}@example.invalid`,
      status: "ATIVO",
    },
  });
  const local = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Estoque fictício" },
  });
  const ctx: ContextoSessao = {
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      avatarUrl: null,
    },
    organizacao: { id: org.id, nome: org.nome },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    podeVerRedeInteira: false,
    ehDiretor: true,
    permissoes: new Set(["*"]),
  };
  return { ctx, local };
}
const opcao = (id: number, name: string, price: number) => ({
  id,
  name,
  status: "ACTIVE",
  price,
});
const item = (
  id: number,
  name: string,
  price: number,
  option_groups: object[] = [],
  outros: object = {},
) => ({
  id,
  name,
  status: "ACTIVE",
  price,
  kind: "regular_item",
  external_code: null,
  promotional_price_active: false,
  promotional_price: null,
  option_groups,
  combo_steps: [],
  ...outros,
});
const cardapio = (calabresa = 21.5, agua = 3) =>
  lerArquivoDeCardapio(
    JSON.stringify({
      categories: [
        {
          id: 1,
          name: "Pizzas",
          status: "ACTIVE",
          items: [
            item(100, "Pizza Média", 0, [
              {
                id: 10,
                name: "Sabores",
                status: "ACTIVE",
                choice_type: "SUMMABLE",
                price_calculation_type: "SUM",
                minimum_quantity: 2,
                maximum_quantity: 2,
                options: [
                  opcao(1, "Calabresa", calabresa),
                  opcao(2, "Filé", 27.5),
                ],
              },
            ]),
            item(101, "Combo do dia", 49, [], {
              promotional_price_active: true,
              promotional_price: 34.9,
            }),
          ],
        },
        {
          id: 2,
          name: "Bebidas",
          status: "ACTIVE",
          items: [item(200, "Água fictícia", agua)],
        },
      ],
    }),
  );
const escolher = (plano: Awaited<ReturnType<typeof conferirCardapio>>) =>
  plano.itens
    .filter((i) => i.situacao === "NOVO" || i.situacao === "MUDOU")
    .map((i) => ({ origem: i.origem, assinatura: i.assinatura }));

test("cardápio importado aparece no PDV e vende sem ficha técnica, sem mexer no estoque", async () => {
  const { ctx, local } = await contexto();
  const plano = await conferirCardapio(ctx, cardapio());
  assert.deepEqual(
    plano.itens.map((i) => i.situacao),
    ["NOVO", "FORA", "NOVO"],
  );
  assert.equal(
    await db.fichaTecnica.count({
      where: { organizacaoId: ctx.organizacao.id },
    }),
    0,
    "conferir não grava",
  );
  assert.deepEqual(await importarCardapio(ctx, cardapio(), escolher(plano)), {
    criados: 2,
    atualizados: 0,
  });

  const caixaId = await abrirCaixa(ctx, {
    saldoInicialCentavos: 0,
    localEstoqueId: local.id,
  });
  const { produtos } = await carregarPdv(ctx);
  const pizza = produtos.find((p) => p.nome === "Pizza Média")!;
  assert.equal(pizza.categoria, "Pizzas");
  assert.equal(pizza.semReceita, true);
  const sabores = pizza.grupos[0].opcoes.map((o) => o.id);
  const vender = async (opcoes: string[], valorCentavos: number) =>
    finalizarVenda(ctx, {
      chave: randomUUID(),
      caixaId,
      modalidade: "BALCAO",
      observacao: "",
      itens: [{ produtoId: pizza.id, quantidade: 1, opcoes, observacao: "" }],
      descontoCentavos: 0,
      taxaCentavos: 0,
      pagamentos: [{ forma: "PIX", valorCentavos }],
    });
  // Duas metades: 21,50 + 27,50. Um sabor só: 2 × 21,50.
  const meioAMeio = await vender(sabores, 4900);
  await vender([sabores[0]], 4300);
  const venda = await db.pdvVenda.findUniqueOrThrow({
    where: { id: meioAMeio },
  });
  assert.equal(venda.totalCentavos, 4900);
  assert.deepEqual(venda.consumo, []);
  assert.equal(
    await db.movimentoEstoque.count({
      where: { unidadeId: ctx.unidadeAtiva!.id },
    }),
    0,
  );

  const preparacao = await obterPreparacaoPdv(ctx);
  assert.equal(preparacao.contadores.bloqueados, 0);
  const receitas = preparacao.etapas.find((e) => e.id === "receitas")!;
  assert.equal(receitas.status, "ATENCAO");
  assert.match(receitas.descricao, /2 produtos/);
});

test("importar de novo atualiza só o que mudou e preserva o que foi editado no Tetteo", async () => {
  const { ctx } = await contexto();
  await importarCardapio(
    ctx,
    cardapio(),
    escolher(await conferirCardapio(ctx, cardapio())),
  );
  const repetido = await conferirCardapio(ctx, cardapio());
  assert.deepEqual(
    repetido.itens.map((i) => i.situacao),
    ["IGUAL", "FORA", "IGUAL"],
  );
  await db.fichaTecnica.updateMany({
    where: { organizacaoId: ctx.organizacao.id, nome: "Água fictícia" },
    data: { nome: "Água da casa", categoria: "Frigobar" },
  });
  const novo = cardapio(23, 3.5);
  const plano = await conferirCardapio(ctx, novo);
  assert.deepEqual(await importarCardapio(ctx, novo, escolher(plano)), {
    criados: 0,
    atualizados: 2,
  });
  const { produtos } = await carregarPdv(ctx);
  assert.equal(produtos.length, 2);
  const agua = produtos.find((p) => p.nome === "Água da casa")!;
  assert.deepEqual([agua.precoCentavos, agua.categoria], [350, "Frigobar"]);
  const pizza = produtos.find((p) => p.nome === "Pizza Média")!;
  assert.equal(pizza.grupos[0].opcoes[0].precoCentavos, 4600);
  const auditadas = await db.auditoria.count({
    where: {
      organizacaoId: ctx.organizacao.id,
      entidade: { in: ["FichaTecnica", "PdvProduto"] },
    },
  });
  // 2 fichas e 2 configurações criadas; depois 1 preço de ficha e 1 de opção.
  assert.equal(auditadas, 6);
});

test("o que mudou depois da conferência é recusado, sem gravar pela metade", async () => {
  const { ctx } = await contexto();
  const escolhidos = escolher(await conferirCardapio(ctx, cardapio()));
  await assert.rejects(
    () => importarCardapio(ctx, cardapio(21.5, 9), escolhidos),
    /Confira de novo/,
  );
  await assert.rejects(
    () =>
      importarCardapio(ctx, cardapio(), [
        ...escolhidos,
        { origem: "cardapioweb:101", assinatura: "x" },
      ]),
    /Confira de novo/,
  );
  assert.equal(
    await db.fichaTecnica.count({
      where: { organizacaoId: ctx.organizacao.id },
    }),
    0,
  );
});

test("importar exige as duas permissões e não enxerga outra organização", async () => {
  const { ctx } = await contexto();
  const outra = await contexto();
  const escolhidos = escolher(await conferirCardapio(ctx, cardapio()));
  for (const permissoes of [
    ["pdv.ver", "pdv.configurar"],
    ["pdv.ver", "cardapio.ver", "cardapio.editar"],
  ]) {
    const restrito = { ...ctx, permissoes: new Set(permissoes) };
    await assert.rejects(
      () => conferirCardapio(restrito, cardapio()),
      /permissão/,
    );
    await assert.rejects(
      () => importarCardapio(restrito, cardapio(), escolhidos),
      /permissão/,
    );
  }
  await importarCardapio(ctx, cardapio(), escolhidos);
  const plano = await conferirCardapio(outra.ctx, cardapio());
  assert.equal(plano.itens[0].situacao, "NOVO");
});

test("arquivo que não é o cardápio é recusado com orientação", () => {
  for (const texto of ["", "não é json", "[]", '{"categories":[{"id":1}]}'])
    assert.throws(() => lerArquivoDeCardapio(texto), /arquivo do cardápio/);
});
