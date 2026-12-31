import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import sharp from "sharp";
import { aceitarComCadastro } from "@/app/(shell)/pdv/pedidos-online/aceitar";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { chaveOpcao, chaveProduto } from "@/modules/pdv/online/cardapio";
import { novoCodigo } from "@/modules/pdv/online/codigo";
import { configInicial } from "@/modules/pdv/online/config";
import {
  consultarConfigOnline,
  preencherVitrine,
  publicarCardapio,
  salvarConfigOnline,
  salvarVitrine,
} from "@/modules/pdv/services/cardapio-online";
import { abrirCaixa, salvarComplementos } from "@/modules/pdv/services/pdv";
import {
  listarPedidosOnline,
  receberPedidoOnline,
} from "@/modules/pdv/services/pedidos-online";
import { db } from "@/server/db";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");
after(async () => {
  await db.pdvLojaOnline.updateMany({ data: { publicada: false } });
  await db.$disconnect();
});

// Quarta-feira, 20h em São Paulo.
const ABERTA = new Date("2026-12-30T23:00:00Z");

async function cenario() {
  await db.pdvLojaOnline.updateMany({ data: { publicada: false } });
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: `online-app-test-${randomUUID()}` },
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
    usuario: { ...usuario, avatarUrl: null },
    organizacao: { id: org.id, nome: org.nome },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    podeVerRedeInteira: false,
    ehDiretor: true,
    permissoes: new Set(["*"]),
  };
  const pizza = await db.fichaTecnica.create({
    data: {
      organizacaoId: org.id,
      nome: "Pizza Grande",
      categoria: "Pizzas",
      precoVenda: 0,
    },
  });
  await salvarComplementos(ctx, {
    produtoId: pizza.id,
    codigo: "",
    grupos: [
      {
        id: "sab",
        nome: "Sabor",
        minimo: 1,
        maximo: 1,
        calculo: "SOMA",
        opcoes: [
          { id: "cal", nome: "CALABRESA", precoCentavos: 4800 },
          { id: "alh", nome: "ALHO", precoCentavos: 4500 },
        ],
      },
    ],
  });
  await db.pdvProduto.update({
    where: {
      organizacaoId_fichaId: { organizacaoId: org.id, fichaId: pizza.id },
    },
    data: { origem: "cardapioweb:7" },
  });
  const pedir = async (telefone: string, nome = "Maria Sobrenome") => {
    await receberPedidoOnline(
      {
        codigo: novoCodigo(),
        nome,
        telefone,
        modalidade: "RETIRADA",
        pagamento: "PIX",
        observacao: "",
        itens: [
          {
            produtoId: pizza.id,
            quantidade: 1,
            opcoes: ["cal"],
            observacao: "",
          },
        ],
        totalCentavos: 4800,
      },
      ABERTA,
    );
    return (await listarPedidosOnline(ctx)).novos.at(-1)!.id;
  };
  const publicar = async () => {
    await salvarConfigOnline(ctx, {
      versao: 0,
      config: { ...configInicial("Pizzaria fictícia"), aceitaEntrega: false },
    });
    await publicarCardapio(ctx, { versao: 1, publicada: true });
    await abrirCaixa(ctx, {
      localEstoqueId: local.id,
      saldoInicialCentavos: 0,
    });
  };
  return { ctx, unidade, pizza, pedir, publicar };
}
const clienteDaVenda = async (vendaId: string) =>
  (await db.pdvVenda.findUniqueOrThrow({ where: { id: vendaId } })).clienteId;

test("aceitar cadastra o cliente uma vez e liga os pedidos seguintes a ele", async () => {
  const { ctx, unidade, pedir, publicar } = await cenario();
  await publicar();
  const primeira = await aceitarComCadastro(ctx, await pedir("84988887777"));
  const segunda = await aceitarComCadastro(
    ctx,
    await pedir("84988887777", "Maria"),
  );
  const contatos = await db.crmContact.findMany({
    where: { storeId: unidade.id },
  });
  assert.equal(contatos.length, 1);
  assert.equal(contatos[0].name, "Maria Sobrenome");
  assert.equal(contatos[0].marketingOptIn, false);
  assert.equal(await clienteDaVenda(primeira.vendaId), contatos[0].id);
  assert.equal(await clienteDaVenda(segunda.vendaId), contatos[0].id);
});

test("quem não mexe no cadastro aceita o pedido do mesmo jeito", async () => {
  const { ctx, unidade, pedir, publicar } = await cenario();
  await publicar();
  const caixa: ContextoSessao = {
    ...ctx,
    ehDiretor: false,
    permissoes: new Set(["pdv.ver", "pdv.vender"]),
  };
  const { vendaId } = await aceitarComCadastro(
    caixa,
    await pedir("84977776666"),
  );
  assert.equal(await clienteDaVenda(vendaId), null);
  assert.equal(
    await db.crmContact.count({ where: { storeId: unidade.id } }),
    0,
  );
});

test("a vitrine só preenche o que está vazio e só do que existe no catálogo", async () => {
  const { ctx, pizza } = await cenario();
  await salvarVitrine(ctx, {
    chave: chaveOpcao("CALABRESA"),
    descricao: "Texto da pessoa dona",
  });
  const foto = new Uint8Array(
    await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#b04020" },
    })
      .jpeg()
      .toBuffer(),
  );
  const externos = [
    {
      de: { origem: "cardapioweb:7" },
      descricao: "8 fatias",
      foto: "https://fotos.invalid/g.jpg",
    },
    { de: { opcao: "Calabresa" }, descricao: "Outro texto", foto: null },
    {
      de: { opcao: "ALHO" },
      descricao: "Alho frito",
      foto: "https://fotos.invalid/quebrada.jpg",
    },
    { de: { opcao: "SABOR ANTIGO" }, descricao: "Não existe", foto: null },
    { de: { origem: "cardapioweb:99" }, descricao: "Combo", foto: null },
  ];
  const baixados: string[] = [];
  const baixar = async (endereco: string) => {
    baixados.push(endereco);
    return endereco.includes("quebrada") ? null : foto;
  };
  assert.deepEqual(await preencherVitrine(ctx, externos, baixar), {
    textos: 2,
    fotos: 1,
    falhas: 1,
  });
  const { vitrine } = await consultarConfigOnline(ctx);
  const por = new Map(vitrine.map((v) => [v.chave, v]));
  assert.equal(por.size, 3);
  assert.equal(por.get(chaveProduto(pizza.id))?.descricao, "8 fatias");
  assert.ok(por.get(chaveProduto(pizza.id))?.arquivoId);
  assert.equal(
    por.get(chaveOpcao("CALABRESA"))?.descricao,
    "Texto da pessoa dona",
  );
  assert.equal(por.get(chaveOpcao("ALHO"))?.descricao, "Alho frito");
  assert.equal(por.get(chaveOpcao("ALHO"))?.arquivoId, null);
  assert.equal(baixados.length, 2);

  assert.deepEqual(
    await preencherVitrine(ctx, externos, async () => null),
    { textos: 0, fotos: 0, falhas: 1 },
    "repetir só tenta a foto que faltou",
  );
  await assert.rejects(
    preencherVitrine(
      { ...ctx, ehDiretor: false, permissoes: new Set(["pdv.ver"]) },
      externos,
      baixar,
    ),
    /permiss/i,
  );
});
