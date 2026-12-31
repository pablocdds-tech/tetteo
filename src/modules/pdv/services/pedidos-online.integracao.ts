import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, describe } from "node:test";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { novoCodigo } from "../online/codigo";
import { chaveOpcao, chaveProduto } from "../online/cardapio";
import type { ConfigLoja } from "../online/config";
import {
  arquivoPublicoDaVitrine,
  carregarCardapioPublico,
  consultarConfigOnline,
  marcarEmFalta,
  pausarCardapio,
  publicarCardapio,
  salvarConfigOnline,
  salvarVitrine,
} from "./cardapio-online";
import { salvarAreaEntrega } from "./entregas";
import { abrirCaixa, salvarComplementos } from "./pdv";
import { moverPedido } from "./pedidos";
import {
  aceitarPedidoOnline,
  acompanharPedidoOnline,
  contarPedidosOnline,
  listarPedidosOnline,
  receberPedidoOnline,
  recusarPedidoOnline,
} from "./pedidos-online";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige banco local exclusivo _test.");
after(async () => {
  await db.pdvLojaOnline.updateMany({ data: { publicada: false } });
  await db.$disconnect();
});

// Quarta-feira, 20h em São Paulo.
const ABERTA = new Date("2026-12-30T23:00:00Z");
const CEDO = new Date("2026-12-30T13:00:00Z");
const config: ConfigLoja = {
  nome: "Pizzaria Fictícia",
  whatsapp: "5584999990000",
  endereco: "Rua Fictícia, 1",
  horarios: Array.from({ length: 7 }, () => ({
    aberto: true,
    abre: "16:30",
    fecha: "23:30",
  })),
  fechamentos: [],
  aceitaEntrega: true,
  aceitaRetirada: true,
  formas: ["PIX", "DINHEIRO", "CREDITO"],
  minimoCentavos: 0,
  retiradaMinutos: 30,
  destaques: [],
  categorias: [],
};

async function cenario({ publicar = true, area = true } = {}) {
  await db.pdvLojaOnline.updateMany({ data: { publicada: false } });
  const slug = `online-test-${randomUUID()}`;
  const org = await db.organizacao.create({
    data: { nome: "Cardápio fictício", slug },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja fictícia", codigo: "TESTE" },
  });
  const outra = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Outra fictícia", codigo: "OUTRA" },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Caixa fictício",
      email: `${slug}@example.invalid`,
      status: "ATIVO",
    },
  });
  const ctx: ContextoSessao = {
    usuario: { ...usuario, avatarUrl: null },
    organizacao: { id: org.id, nome: org.nome },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade, outra],
    podeVerRedeInteira: true,
    permissoes: new Set(["*"]),
    ehDiretor: true,
  };
  const com = (...permissoes: string[]): ContextoSessao => ({
    ...ctx,
    permissoes: new Set(permissoes),
    ehDiretor: false,
  });
  const local = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Cozinha fictícia" },
  });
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
        nome: "Escolha seu sabor",
        minimo: 1,
        maximo: 2,
        calculo: "MEDIA",
        opcoes: [
          { id: "cal", nome: "CALABRESA", precoCentavos: 4800 },
          { id: "fra", nome: "FRANGO COM CATUPIRY", precoCentavos: 5400 },
        ],
      },
    ],
  });
  if (area)
    await salvarAreaEntrega(ctx, {
      id: randomUUID(),
      versao: 0,
      nome: "Perto",
      cidade: "Mossoró",
      uf: "RN",
      bairros: ["Centro"],
      freteCentavos: 700,
      prazoMinutos: 45,
      ativa: true,
    });
  await salvarConfigOnline(ctx, { versao: 0, config });
  if (publicar) await publicarCardapio(ctx, { versao: 1, publicada: true });
  const abrir = () =>
    abrirCaixa(ctx, { saldoInicialCentavos: 0, localEstoqueId: local.id });
  const retirada = (troca: object = {}) => ({
    codigo: novoCodigo(),
    nome: "Maria Sobrenome",
    telefone: "84988887777",
    modalidade: "RETIRADA",
    pagamento: "PIX",
    observacao: "",
    itens: [
      {
        produtoId: pizza.id,
        quantidade: 1,
        opcoes: ["cal", "fra"],
        observacao: "sem cebola",
      },
    ],
    totalCentavos: 5100,
    ...troca,
  });
  const entrega = (troca: object = {}) =>
    retirada({
      modalidade: "ENTREGA",
      endereco: {
        logradouro: "Rua do Cliente",
        numero: "10",
        complemento: "",
        bairro: "centro",
        referencia: "Portão azul",
      },
      totalCentavos: 5800,
      ...troca,
    });
  const novos = () =>
    db.pdvPedidoOnline.findMany({ where: { unidadeId: unidade.id } });
  return {
    ctx,
    com,
    org,
    unidade,
    outra,
    pizza,
    abrir,
    retirada,
    entrega,
    novos,
  };
}

describe("configuração do cardápio online", () => {
  test("só publica completo, por quem configura, e a versão antiga é recusada", async () => {
    const c = await cenario({ publicar: false, area: false });
    assert.equal(await carregarCardapioPublico(ABERTA), null);
    await assert.rejects(
      salvarConfigOnline(c.com("pdv.ver", "pdv.vender"), {
        versao: 1,
        config,
      }),
    );
    await assert.rejects(
      publicarCardapio(c.ctx, { versao: 1, publicada: true }),
      /área de entrega/,
    );
    await salvarConfigOnline(c.ctx, {
      versao: 1,
      config: { ...config, aceitaEntrega: false },
    });
    await assert.rejects(
      salvarConfigOnline(c.ctx, { versao: 1, config }),
      /mudou/,
    );
    await publicarCardapio(c.ctx, { versao: 2, publicada: true });
    const publico = await carregarCardapioPublico(ABERTA);
    assert.equal(publico?.loja.nome, "Pizzaria Fictícia");
    assert.equal(publico?.situacao.aberta, true);
    assert.equal(publico?.geradoEm, ABERTA.getTime());
    assert.equal(publico?.cobertura, null);
    assert.equal(publico?.cardapio.categorias[0].produtos.length, 1);
  });
  test("uma unidade só fica no endereço público", async () => {
    const c = await cenario();
    const outra = { ...c.ctx, unidadeAtiva: c.outra };
    await salvarConfigOnline(outra, {
      versao: 0,
      config: { ...config, aceitaEntrega: false },
    });
    await assert.rejects(
      publicarCardapio(outra, { versao: 1, publicada: true }),
      /outra unidade/,
    );
    assert.equal((await consultarConfigOnline(outra)).publicada, false);
  });
  test("operador pausa e marca falta sem poder configurar", async () => {
    const c = await cenario();
    const operador = c.com("pdv.ver", "pdv.operar");
    await marcarEmFalta(operador, {
      chave: chaveOpcao("Calabresa"),
      emFalta: true,
    });
    const publico = await carregarCardapioPublico(ABERTA);
    assert.equal(
      publico?.cardapio.categorias[0].produtos[0].grupos[0].opcoes[0].emFalta,
      true,
    );
    await assert.rejects(
      receberPedidoOnline(c.retirada(), ABERTA),
      /Calabresa acabou/,
    );
    await marcarEmFalta(operador, {
      chave: chaveOpcao("Calabresa"),
      emFalta: false,
    });
    await pausarCardapio(operador, { minutos: 30 }, ABERTA);
    await assert.rejects(receberPedidoOnline(c.retirada(), ABERTA), /pausados/);
    await pausarCardapio(operador, { minutos: 0 }, ABERTA);
    await receberPedidoOnline(c.retirada(), ABERTA);
    await assert.rejects(
      pausarCardapio(c.com("pdv.ver"), { minutos: 30 }, ABERTA),
    );
  });
  test("a foto só é pública enquanto está na vitrine publicada", async () => {
    const c = await cenario();
    const arquivo = await db.arquivo.create({
      data: {
        organizacaoId: c.org.id,
        unidadeId: c.unidade.id,
        caminho: "2026/12/ficticio.webp",
        tipo: "image/webp",
        tamanho: 1,
        nomeOriginal: "foto",
        permissaoLeitura: "pdv.ver",
        entidade: "PdvVitrine",
      },
    });
    assert.equal(await arquivoPublicoDaVitrine(arquivo.id), false);
    await salvarVitrine(c.ctx, {
      chave: chaveProduto(c.pizza.id),
      descricao: "Oito fatias",
      arquivoId: arquivo.id,
    });
    assert.equal(await arquivoPublicoDaVitrine(arquivo.id), true);
    await publicarCardapio(c.ctx, { versao: 2, publicada: false });
    assert.equal(await arquivoPublicoDaVitrine(arquivo.id), false);
    const alheio = await cenario();
    await assert.rejects(
      salvarVitrine(alheio.ctx, {
        chave: chaveProduto(alheio.pizza.id),
        descricao: "",
        arquivoId: arquivo.id,
      }),
      /foto/i,
    );
  });
});

describe("recebimento do pedido", () => {
  test("grava o que o servidor calculou e repete sem duplicar", async () => {
    const c = await cenario();
    const entrada = c.entrega();
    await Promise.all([
      receberPedidoOnline(entrada, ABERTA),
      receberPedidoOnline(entrada, ABERTA),
    ]);
    const [p, ...resto] = await c.novos();
    assert.equal(resto.length, 0);
    assert.equal(p.status, "NOVO");
    assert.equal(p.subtotalCentavos, 5100);
    assert.equal(p.freteCentavos, 700);
    assert.equal(p.totalCentavos, 5800);
    assert.ok(!JSON.stringify(p).includes(entrada.codigo));
    await assert.rejects(
      receberPedidoOnline({ ...entrada, observacao: "outro" }, ABERTA),
      /já foi enviado/,
    );
    assert.equal(
      await db.pdvVenda.count({ where: { unidadeId: c.unidade.id } }),
      0,
    );
  });
  test("recusa total desatualizado, loja fechada, bairro e forma fora", async () => {
    const c = await cenario();
    await assert.rejects(
      receberPedidoOnline(c.retirada({ totalCentavos: 100 }), ABERTA),
      /preço mudou/,
    );
    await assert.rejects(receberPedidoOnline(c.retirada(), CEDO), /Fechado/);
    await assert.rejects(
      receberPedidoOnline(
        c.entrega({
          endereco: {
            logradouro: "Rua",
            numero: "1",
            complemento: "",
            bairro: "Longe",
            referencia: "",
          },
        }),
        ABERTA,
      ),
      /não entregamos/i,
    );
    await assert.rejects(
      receberPedidoOnline(c.retirada({ pagamento: "DEBITO" }), ABERTA),
      /pagamento/,
    );
    await salvarConfigOnline(c.ctx, {
      versao: 2,
      config: { ...config, minimoCentavos: 6000, aceitaRetirada: false },
    });
    await assert.rejects(
      receberPedidoOnline(c.retirada(), ABERTA),
      /retirada/i,
    );
    await assert.rejects(
      receberPedidoOnline(c.entrega(), ABERTA),
      /pedido mínimo/i,
    );
    assert.equal((await c.novos()).length, 0);
  });
  test("o mesmo telefone não enche a fila", async () => {
    const c = await cenario();
    for (let i = 0; i < 3; i++) await receberPedidoOnline(c.retirada(), ABERTA);
    await assert.rejects(
      receberPedidoOnline(c.retirada(), ABERTA),
      /esperando a confirmação/,
    );
    assert.deepEqual(await contarPedidosOnline(c.ctx), {
      novos: 3,
      publicada: true,
    });
  });
  test("sem cardápio publicado não há como pedir", async () => {
    const c = await cenario({ publicar: false });
    await assert.rejects(receberPedidoOnline(c.retirada(), ABERTA));
  });
});

describe("decisão da equipe", () => {
  test("aceitar exige caixa e cria venda pendente com o valor que o cliente viu", async () => {
    const c = await cenario();
    const entrada = c.entrega({
      pagamento: "DINHEIRO",
      trocoParaCentavos: 10000,
    });
    await receberPedidoOnline(entrada, ABERTA);
    const [p] = await c.novos();
    await assert.rejects(aceitarPedidoOnline(c.ctx, { id: p.id }), /caixa/i);
    await c.abrir();
    await assert.rejects(
      aceitarPedidoOnline(c.com("pdv.ver", "pdv.operar"), { id: p.id }),
    );
    const vendas = await Promise.all([
      aceitarPedidoOnline(c.com("pdv.ver", "pdv.vender"), { id: p.id }),
      aceitarPedidoOnline(c.com("pdv.ver", "pdv.vender"), { id: p.id }),
    ]);
    assert.equal(vendas[0].vendaId, vendas[1].vendaId);
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: vendas[0].vendaId },
      include: { pedido: true },
    });
    assert.equal(venda.status, "PENDENTE");
    assert.equal(venda.totalCentavos, 5800);
    assert.equal(venda.freteCentavos, 700);
    assert.equal(venda.pedido?.status, "COZINHA");
    assert.match(venda.observacao, /Cardápio online: Maria/);
    assert.match(venda.observacao, /troco para R\$ 100,00/);
    assert.ok(!venda.observacao.includes("88887777"));
    const entregaGravada = venda.entrega as {
      telefone: string;
      endereco: { cidade: string };
    };
    assert.equal(entregaGravada.telefone, "84988887777");
    assert.equal(entregaGravada.endereco.cidade, "Mossoró");
    assert.equal(
      await db.pdvVenda.count({ where: { unidadeId: c.unidade.id } }),
      1,
    );
  });
  test("a taxa combinada vale mesmo se a área mudar antes do aceite", async () => {
    const c = await cenario();
    await receberPedidoOnline(c.entrega(), ABERTA);
    await db.pdvAreaEntrega.updateMany({
      where: { unidadeId: c.unidade.id },
      data: { freteCentavos: 2000, versao: { increment: 1 } },
    });
    await c.abrir();
    const [p] = await c.novos();
    const { vendaId } = await aceitarPedidoOnline(c.ctx, { id: p.id });
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: vendaId },
    });
    assert.equal(venda.totalCentavos, 5800);
  });
  test("preço mudado depois do pedido trava o aceite sem deixar venda", async () => {
    const c = await cenario();
    await receberPedidoOnline(c.retirada(), ABERTA);
    await c.abrir();
    await db.fichaTecnica.update({
      where: { id: c.pizza.id },
      data: { precoVenda: 5 },
    });
    const [p] = await c.novos();
    await assert.rejects(
      aceitarPedidoOnline(c.ctx, { id: p.id }),
      /preço mudou/,
    );
    assert.equal(
      await db.pdvVenda.count({ where: { unidadeId: c.unidade.id } }),
      0,
    );
    assert.equal((await c.novos())[0].status, "NOVO");
  });
  test("recusado não pode ser aceito, e o cliente vê o motivo", async () => {
    const c = await cenario();
    const entrada = c.retirada();
    await receberPedidoOnline(entrada, ABERTA);
    const [p] = await c.novos();
    await recusarPedidoOnline(c.ctx, {
      id: p.id,
      motivo: "Forno em manutenção",
    });
    await c.abrir();
    await assert.rejects(aceitarPedidoOnline(c.ctx, { id: p.id }), /recusado/);
    const visto = await acompanharPedidoOnline(entrada.codigo);
    assert.equal(visto?.etapa, "RECUSADO");
    assert.equal(visto?.motivo, "Forno em manutenção");
  });
  test("outra unidade não vê nem decide o pedido", async () => {
    const c = await cenario();
    await receberPedidoOnline(c.retirada(), ABERTA);
    const [p] = await c.novos();
    const outra = { ...c.ctx, unidadeAtiva: c.outra };
    assert.deepEqual((await listarPedidosOnline(outra)).novos, []);
    await assert.rejects(aceitarPedidoOnline(outra, { id: p.id }));
    await assert.rejects(
      recusarPedidoOnline(outra, { id: p.id, motivo: "Outra loja" }),
    );
    assert.equal((await listarPedidosOnline(c.ctx)).novos.length, 1);
  });
});

test("acompanhamento segue o quadro e não revela telefone nem endereço", async () => {
  const c = await cenario();
  const entrada = c.entrega();
  await receberPedidoOnline(entrada, ABERTA);
  assert.equal(await acompanharPedidoOnline(novoCodigo()), null);
  assert.equal(await acompanharPedidoOnline("curto"), null);
  const antes = await acompanharPedidoOnline(entrada.codigo);
  assert.equal(antes?.etapa, "RECEBIDO");
  assert.equal(antes?.nome, "Maria");
  assert.equal(antes?.totalCentavos, 5800);
  assert.deepEqual(antes?.itens[0].opcoes, [
    "Calabresa",
    "Frango com catupiry",
  ]);
  const texto = JSON.stringify(antes);
  for (const segredo of ["88887777", "Rua do Cliente", "Portão", "Sobrenome"])
    assert.ok(!texto.includes(segredo), segredo);
  await c.abrir();
  const [p] = await c.novos();
  const { vendaId } = await aceitarPedidoOnline(c.ctx, { id: p.id });
  assert.equal(
    (await acompanharPedidoOnline(entrada.codigo))?.etapa,
    "PREPARO",
  );
  const pedido = await db.pdvPedido.findUniqueOrThrow({ where: { vendaId } });
  await moverPedido(c.ctx, {
    pedidoId: pedido.id,
    versao: pedido.versao,
    destino: "AGUARDANDO_COLETA",
  });
  const depois = await acompanharPedidoOnline(entrada.codigo);
  assert.equal(depois?.etapa, "PRONTO");
  assert.equal(depois?.numero, pedido.numero);
});
