import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, describe } from "node:test";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import type { PedidoDeAplicativo } from "@/lib/pedido-aplicativo";
import { db } from "@/server/db";
import { chaveOpcao, chaveProduto } from "../online/cardapio";
import type { ConfigLoja } from "../online/config";
import {
  marcarEmFalta,
  pausarCardapio,
  salvarConfigOnline,
  salvarVitrine,
} from "./cardapio-online";
import { abrirCaixa, cancelarVenda, salvarComplementos } from "./pdv";
import { moverPedido } from "./pedidos";
import {
  cardapioParaAplicativos,
  fotoDaVitrineDaUnidade,
  registrarPedidoDeAplicativo,
  situacoesDasVendas,
} from "./pedidos-aplicativo";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige banco local exclusivo _test.");
after(async () => db.$disconnect());

// Quarta-feira, 20h em São Paulo.
const AGORA = new Date("2026-12-30T23:00:00Z");
const config: ConfigLoja = {
  nome: "Pizzaria Fictícia",
  whatsapp: "5584999990000",
  endereco: "Rua Fictícia, 1",
  horarios: Array.from({ length: 7 }, (_, dia) => ({
    // Só o domingo (posição 0) fecha: prova que a ordem dos dias não mudou.
    aberto: dia !== 0,
    abre: "16:30",
    fecha: "23:30",
  })),
  fechamentos: ["2027-01-01"],
  aceitaEntrega: true,
  aceitaRetirada: false,
  formas: ["PIX", "DINHEIRO", "CREDITO"],
  minimoCentavos: 2000,
  retiradaMinutos: 30,
  destaques: [],
  // Fora da ordem alfabética de propósito, e com uma categoria escondida.
  categorias: [
    { nome: "Pizzas", visivel: true },
    { nome: "Interno", visivel: false },
    { nome: "Bebidas", visivel: true },
  ],
};

async function cenario({ abrir = true } = {}) {
  const slug = `aplicativo-test-${randomUUID()}`;
  const org = await db.organizacao.create({
    data: { nome: "Aplicativo fictício", slug },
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
  // O aceite automático age como quem abriu o caixa, lido do banco: aqui o
  // acesso precisa existir de verdade, não só num contexto montado à mão.
  const papel = await db.papel.create({
    data: {
      organizacaoId: org.id,
      nome: "Diretor fictício",
      permissoes: { create: [{ chave: "*" }] },
    },
  });
  const acesso = await db.acesso.create({
    data: {
      usuarioId: usuario.id,
      organizacaoId: org.id,
      unidadeId: null,
      papelId: papel.id,
    },
  });
  const ctx = (await contextoDeFundo(usuario.id, unidade.id))!;
  assert.ok(ctx, "o contexto de quem abre o caixa precisa existir");
  const local = await db.localEstoque.create({
    data: { unidadeId: unidade.id, nome: "Cozinha fictícia" },
  });
  const localOutra = await db.localEstoque.create({
    data: { unidadeId: outra.id, nome: "Cozinha da outra" },
  });
  const pizza = await db.fichaTecnica.create({
    data: {
      organizacaoId: org.id,
      nome: "PIZZA GRANDE",
      tipo: "PRATO",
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
  const lata = await db.insumo.create({
    data: {
      organizacaoId: org.id,
      nome: "Lata fictícia",
      unidadeMedida: "UN",
      custoMedio: "2",
    },
  });
  const refri = await db.fichaTecnica.create({
    data: {
      organizacaoId: org.id,
      nome: "Refrigerante lata",
      tipo: "PRATO",
      categoria: "Bebidas",
      precoVenda: "6",
      rendimento: "1",
      itens: { create: { insumoId: lata.id, quantidade: "1", unidade: "UN" } },
    },
  });
  await db.fichaTecnica.create({
    data: {
      organizacaoId: org.id,
      nome: "Item interno",
      tipo: "PRATO",
      categoria: "Interno",
      precoVenda: "1",
    },
  });
  await db.posicaoEstoque.create({
    data: {
      unidadeId: unidade.id,
      localId: local.id,
      insumoId: lata.id,
      quantidade: "3",
    },
  });
  await salvarConfigOnline(ctx, { versao: 0, config });
  if (abrir)
    await abrirCaixa(ctx, {
      saldoInicialCentavos: 0,
      localEstoqueId: local.id,
    });

  const escopo = { organizacaoId: org.id, unidadeId: unidade.id };
  const escopoOutra = { organizacaoId: org.id, unidadeId: outra.id };
  /** Retirada de uma pizza meio a meio (R$ 51,00), paga no aplicativo. */
  const retirada = (troca: Partial<PedidoDeAplicativo> = {}) =>
    ({
      chave: randomUUID(),
      origem: "Aplicativo Fictício",
      numeroOrigem: "A-123",
      modalidade: "RETIRADA",
      cliente: { nome: "Maria Sobrenome", telefone: "84988887777" },
      itens: [
        {
          produtoId: pizza.id,
          quantidade: 1,
          opcoes: ["cal", "fra"],
          observacao: "sem cebola",
        },
      ],
      itensCentavos: 5100,
      outrasTaxasCentavos: 0,
      descontoCentavos: 0,
      totalCentavos: 5100,
      pagamento: {
        pagoCentavos: 5100,
        pendenteCentavos: 0,
        forma: "PIX",
        descricao: "Pix do aplicativo",
        trocoParaCentavos: null,
      },
      observacao: "",
      ...troca,
    }) satisfies PedidoDeAplicativo;
  const endereco = {
    logradouro: "Rua do Cliente",
    numero: "10",
    complemento: "",
    bairro: "Centro",
    cidade: "Mossoró",
    uf: "RN",
    cep: "59600-000",
    referencia: "Portão azul",
  };
  const vendas = () => db.pdvVenda.count({ where: escopo });
  const cards = () => db.pdvPedido.count({ where: escopo });
  const saldo = async () =>
    Number(
      (
        await db.posicaoEstoque.findFirstOrThrow({
          where: {
            unidadeId: unidade.id,
            localId: local.id,
            insumoId: lata.id,
          },
        })
      ).quantidade,
    );
  const movimentos = () =>
    db.movimentoEstoque.count({ where: { unidadeId: unidade.id } });
  return {
    ctx,
    org,
    unidade,
    outra,
    usuario,
    acesso,
    local,
    localOutra,
    pizza,
    refri,
    escopo,
    escopoOutra,
    retirada,
    endereco,
    vendas,
    cards,
    saldo,
    movimentos,
  };
}
async function recusado(
  resultado: ReturnType<typeof registrarPedidoDeAplicativo>,
  motivo: RegExp,
) {
  const r = await resultado;
  assert.equal(r.ok, false);
  if (r.ok) throw new Error("deveria ter recusado");
  assert.match(r.motivo, motivo);
  // O motivo é lido pela equipe e nunca leva dado do cliente.
  for (const segredo of ["Maria", "Sobrenome", "8888", "Rua do Cliente"])
    assert.ok(!r.motivo.includes(segredo), segredo);
}
async function aceito(
  resultado: ReturnType<typeof registrarPedidoDeAplicativo>,
) {
  const r = await resultado;
  if (!r.ok) throw new Error(`deveria ter aceitado: ${r.motivo}`);
  return r;
}

describe("cardápio para aplicativos", () => {
  test("sai da unidade pedida, sem precisar estar publicada, na ordem escolhida", async () => {
    const c = await cenario({ abrir: false });
    assert.equal(
      await db.pdvLojaOnline.count({ where: { ...c.escopo, publicada: true } }),
      0,
    );
    const cardapio = await cardapioParaAplicativos(c.escopo, AGORA);
    assert.ok(cardapio);
    assert.deepEqual(
      cardapio.categorias.map((x) => x.nome),
      ["Pizzas", "Bebidas"],
    );
    assert.equal(cardapio.loja.nome, "Pizzaria Fictícia");
    assert.match(cardapio.loja.whatsapp, /84999990000$/);
    assert.equal(cardapio.loja.aceitaEntrega, true);
    assert.equal(cardapio.loja.aceitaRetirada, false);
    assert.equal(cardapio.loja.minimoCentavos, 2000);
    assert.equal(cardapio.loja.retiradaMinutos, 30);
    assert.equal(cardapio.loja.fusoHorario, "America/Sao_Paulo");
    assert.equal(cardapio.loja.pausada, false);
    assert.equal(cardapio.loja.logo, null);
    assert.equal(cardapio.loja.horarios.length, 7);
    assert.deepEqual(
      cardapio.loja.horarios.map((d) => d.aberto),
      [false, true, true, true, true, true, true],
    );
    assert.deepEqual(cardapio.loja.fechamentos, ["2027-01-01"]);
    assert.ok(Number.isFinite(Date.parse(cardapio.atualizadoEm)));
    const [pizza] = cardapio.categorias[0].produtos;
    assert.equal(pizza.id, c.pizza.id);
    assert.equal(pizza.nome, "Pizza grande");
    assert.equal(pizza.baseCentavos, 0);
    assert.equal(pizza.emFalta, false);
    assert.equal(pizza.grupos[0].calculo, "MEDIA");
    assert.deepEqual(
      pizza.grupos[0].opcoes.map((o) => [o.id, o.nome, o.precoCentavos]),
      [
        ["cal", "Calabresa", 4800],
        ["fra", "Frango com catupiry", 5400],
      ],
    );
    assert.equal(cardapio.categorias[1].produtos[0].baseCentavos, 600);
    // Nada interno atravessa: nem ficha, nem código, nem aviso de receita.
    const texto = JSON.stringify(cardapio);
    for (const interno of ["fichaId", "semReceita", "codigo", "Item interno"])
      assert.ok(!texto.includes(interno), interno);
  });
  test("unidade sem cardápio configurado usa o ponto de partida; inexistente devolve nulo", async () => {
    const c = await cenario({ abrir: false });
    const cardapio = await cardapioParaAplicativos(c.escopoOutra, AGORA);
    assert.equal(cardapio?.loja.nome, "Outra fictícia");
    assert.equal(cardapio?.loja.pausada, false);
    assert.deepEqual(
      cardapio?.categorias.map((x) => x.nome),
      ["Bebidas", "Interno", "Pizzas"],
    );
    assert.equal(
      await cardapioParaAplicativos(
        { organizacaoId: c.org.id, unidadeId: randomUUID() },
        AGORA,
      ),
      null,
    );
    const alheio = await cenario({ abrir: false });
    assert.equal(
      await cardapioParaAplicativos(
        { organizacaoId: alheio.org.id, unidadeId: c.unidade.id },
        AGORA,
      ),
      null,
    );
    await db.unidade.update({
      where: { id: c.outra.id },
      data: { ativa: false },
    });
    assert.equal(await cardapioParaAplicativos(c.escopoOutra, AGORA), null);
  });
  test("mostra o que está em falta e a pausa, só enquanto ela dura", async () => {
    const c = await cenario({ abrir: false });
    await marcarEmFalta(c.ctx, {
      chave: chaveOpcao("Calabresa"),
      emFalta: true,
    });
    await marcarEmFalta(c.ctx, {
      chave: chaveProduto(c.refri.id),
      emFalta: true,
    });
    await pausarCardapio(c.ctx, { minutos: 30 }, AGORA);
    const cardapio = await cardapioParaAplicativos(c.escopo, AGORA);
    assert.ok(cardapio);
    const [pizza] = cardapio.categorias[0].produtos;
    // Ainda sobra um sabor para o mínimo de um: a pizza continua à venda.
    assert.equal(pizza.emFalta, false);
    assert.deepEqual(
      pizza.grupos[0].opcoes.map((o) => o.emFalta),
      [true, false],
    );
    assert.equal(cardapio.categorias[1].produtos[0].emFalta, true);
    assert.equal(cardapio.loja.pausada, true);
    const depois = await cardapioParaAplicativos(
      c.escopo,
      new Date(AGORA.getTime() + 31 * 60_000),
    );
    assert.equal(depois?.loja.pausada, false);
    // A outra unidade não herda falta nem pausa.
    const outra = await cardapioParaAplicativos(c.escopoOutra, AGORA);
    assert.equal(outra?.loja.pausada, false);
    assert.ok(
      outra?.categorias.every((x) => x.produtos.every((p) => !p.emFalta)),
    );
  });
  test("a foto da vitrine vale só para a unidade que a usa", async () => {
    const c = await cenario({ abrir: false });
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
    assert.equal(await fotoDaVitrineDaUnidade(c.escopo, arquivo.id), false);
    await salvarVitrine(c.ctx, {
      chave: chaveProduto(c.pizza.id),
      descricao: "Oito fatias",
      arquivoId: arquivo.id,
    });
    assert.equal(await fotoDaVitrineDaUnidade(c.escopo, arquivo.id), true);
    assert.equal(
      await fotoDaVitrineDaUnidade(c.escopoOutra, arquivo.id),
      false,
    );
    assert.equal(await fotoDaVitrineDaUnidade(c.escopo, randomUUID()), false);
    const cardapio = await cardapioParaAplicativos(c.escopo, AGORA);
    const [pizza] = cardapio!.categorias[0].produtos;
    assert.equal(pizza.foto, arquivo.id);
    assert.equal(pizza.descricao, "Oito fatias");
    const outra = await cardapioParaAplicativos(c.escopoOutra, AGORA);
    assert.ok(!JSON.stringify(outra).includes(arquivo.id));
  });
});

describe("pedido de aplicativo vira venda", () => {
  test("entrega paga no aplicativo: venda concluída, com frete, cozinha e baixa de estoque", async () => {
    const c = await cenario();
    const pedido = c.retirada({
      modalidade: "ENTREGA",
      entrega: { endereco: c.endereco, freteCentavos: 700, prazoMinutos: 45 },
      itens: [
        {
          produtoId: c.pizza.id,
          quantidade: 1,
          opcoes: ["cal", "fra"],
          observacao: "sem cebola",
        },
        { produtoId: c.refri.id, quantidade: 2, opcoes: [], observacao: "" },
      ],
      itensCentavos: 6300,
      totalCentavos: 7000,
      pagamento: {
        pagoCentavos: 7000,
        pendenteCentavos: 0,
        forma: "CREDITO",
        descricao: "Crédito Visa",
        trocoParaCentavos: null,
      },
      observacao: "Tocar a campainha",
    });
    const r = await aceito(registrarPedidoDeAplicativo(c.escopo, pedido));
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
      include: { pedido: true },
    });
    assert.equal(venda.organizacaoId, c.org.id);
    assert.equal(venda.unidadeId, c.unidade.id);
    assert.equal(venda.chave, pedido.chave);
    assert.equal(venda.status, "CONCLUIDA");
    assert.equal(venda.modalidade, "ENTREGA");
    assert.equal(venda.usuarioId, c.usuario.id);
    assert.equal(venda.clienteId, null);
    assert.equal(venda.subtotalCentavos, 6300);
    assert.equal(venda.descontoCentavos, 0);
    assert.equal(venda.taxaCentavos, 0);
    assert.equal(venda.freteCentavos, 700);
    assert.equal(venda.totalCentavos, 7000);
    assert.equal(venda.trocoCentavos, 0);
    assert.deepEqual(venda.pagamentos, [
      { forma: "CREDITO", valorCentavos: 7000 },
    ]);
    assert.equal(venda.pedido?.status, "COZINHA");
    assert.equal(venda.pedido?.numero, r.numero);
    assert.match(
      venda.observacao,
      /^Aplicativo Fictício nº A-123\. Aceito automaticamente\. Pago no aplicativo \(Crédito Visa\)\. Tocar a campainha$/,
    );
    assert.ok(!venda.observacao.includes("88887777"));
    const entrega = venda.entrega as {
      destinatario: string;
      telefone: string;
      motivoFreteManual: string;
      areaNome: string | null;
      endereco: { cidade: string; uf: string; cep: string };
    };
    assert.equal(entrega.destinatario, "Maria Sobrenome");
    assert.equal(entrega.telefone, "84988887777");
    assert.equal(
      entrega.motivoFreteManual,
      "Taxa do aplicativo Aplicativo Fictício",
    );
    assert.equal(entrega.areaNome, null);
    assert.deepEqual(entrega.endereco.cidade, "Mossoró");
    assert.equal(entrega.endereco.cep, "59600000");
    assert.equal(await c.saldo(), 1);
    assert.equal(await c.movimentos(), 1);
    assert.equal(await c.vendas(), 1);
  });
  test("retirada a pagar na loja: venda pendente, sem pagamento lançado", async () => {
    const c = await cenario();
    const r = await aceito(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          pagamento: {
            pagoCentavos: 0,
            pendenteCentavos: 5100,
            forma: "DINHEIRO",
            descricao: "Dinheiro",
            trocoParaCentavos: 10000,
          },
        }),
      ),
    );
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
      include: { pedido: true },
    });
    assert.equal(venda.status, "PENDENTE");
    assert.equal(venda.modalidade, "RETIRADA");
    assert.equal(venda.totalCentavos, 5100);
    assert.equal(venda.freteCentavos, 0);
    assert.equal(venda.entrega, null);
    assert.deepEqual(venda.pagamentos, []);
    assert.equal(venda.recebidoEm, null);
    assert.equal(venda.pedido?.status, "COZINHA");
    assert.match(
      venda.observacao,
      /Cobrar na retirada: R\$ 51,00 \(Dinheiro\), troco para R\$ 100,00\./,
    );
  });
  test("pago em parte fica pendente, com o que já entrou na observação", async () => {
    const c = await cenario();
    const r = await aceito(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          pagamento: {
            pagoCentavos: 2000,
            pendenteCentavos: 3100,
            forma: "PIX",
            descricao: "Vale",
            trocoParaCentavos: null,
          },
        }),
      ),
    );
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
    });
    assert.equal(venda.status, "PENDENTE");
    assert.deepEqual(venda.pagamentos, []);
    assert.match(
      venda.observacao,
      /Já pago no aplicativo: R\$ 20,00\. Cobrar na retirada: R\$ 31,00\./,
    );
  });
  test("pago em dinheiro no aplicativo não entra como dinheiro na gaveta", async () => {
    const c = await cenario();
    const r = await aceito(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          pagamento: {
            pagoCentavos: 5100,
            pendenteCentavos: 0,
            forma: "DINHEIRO",
            descricao: "Saldo da carteira",
            trocoParaCentavos: null,
          },
        }),
      ),
    );
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
    });
    assert.equal(venda.status, "CONCLUIDA");
    assert.deepEqual(venda.pagamentos, [{ forma: "PIX", valorCentavos: 5100 }]);
  });
  test("preço menor no aplicativo entra como desconto e vale o total do aplicativo", async () => {
    const c = await cenario();
    const r = await aceito(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          itensCentavos: 4500,
          totalCentavos: 4500,
          pagamento: {
            pagoCentavos: 4500,
            pendenteCentavos: 0,
            forma: "PIX",
            descricao: "Pix",
            trocoParaCentavos: null,
          },
        }),
      ),
    );
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
    });
    assert.equal(venda.subtotalCentavos, 5100);
    assert.equal(venda.descontoCentavos, 600);
    assert.equal(venda.taxaCentavos, 0);
    assert.equal(venda.totalCentavos, 4500);
    assert.match(venda.observacao, /difere do PDV em R\$ 6,00\./);
  });
  test("preço maior no aplicativo entra como taxa, junto das outras taxas", async () => {
    const c = await cenario();
    const r = await aceito(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          itensCentavos: 6000,
          outrasTaxasCentavos: 200,
          descontoCentavos: 500,
          totalCentavos: 5700,
          pagamento: {
            pagoCentavos: 5700,
            pendenteCentavos: 0,
            forma: "DEBITO",
            descricao: "Débito",
            trocoParaCentavos: null,
          },
        }),
      ),
    );
    const venda = await db.pdvVenda.findUniqueOrThrow({
      where: { id: r.vendaId },
    });
    assert.equal(venda.subtotalCentavos, 5100);
    assert.equal(venda.descontoCentavos, 500);
    assert.equal(venda.taxaCentavos, 1100);
    assert.equal(venda.totalCentavos, 5700);
    assert.match(venda.observacao, /difere do PDV em R\$ 9,00\./);
  });
  test("o mesmo pedido entregue duas vezes, em sequência ou ao mesmo tempo, cria uma venda só", async () => {
    const c = await cenario();
    const pedido = c.retirada();
    const juntos = await Promise.all([
      registrarPedidoDeAplicativo(c.escopo, pedido),
      registrarPedidoDeAplicativo(c.escopo, pedido),
      registrarPedidoDeAplicativo(c.escopo, pedido),
    ]);
    const primeiro = await aceito(Promise.resolve(juntos[0]));
    for (const r of juntos) assert.deepEqual(r, primeiro);
    // Depois, mesmo com o conteúdo diferente, vale a venda que já existe.
    const repetido = await registrarPedidoDeAplicativo(c.escopo, {
      ...pedido,
      observacao: "chegou de novo",
    });
    assert.deepEqual(repetido, primeiro);
    assert.equal(await c.vendas(), 1);
    assert.equal(await c.cards(), 1);
    // Dois pedidos diferentes ao mesmo tempo ganham números seguidos.
    const [a, b] = await Promise.all([
      aceito(registrarPedidoDeAplicativo(c.escopo, c.retirada())),
      aceito(registrarPedidoDeAplicativo(c.escopo, c.retirada())),
    ]);
    assert.notEqual(a.vendaId, b.vendaId);
    assert.deepEqual(
      [a.numero, b.numero].sort((x, y) => x - y),
      [primeiro.numero + 1, primeiro.numero + 2],
    );
    assert.equal(await c.vendas(), 3);
  });
});

describe("pedido de aplicativo recusado não deixa rastro", () => {
  test("contas que não fecham", async () => {
    const c = await cenario();
    for (const troca of [
      // Total maior que a soma.
      {
        totalCentavos: 9999,
        pagamento: { ...c.retirada().pagamento, pagoCentavos: 9999 },
      },
      // Pago mais pendente diferente do total.
      { pagamento: { ...c.retirada().pagamento, pagoCentavos: 5000 } },
      // Desconto maior que os itens do PDV.
      {
        descontoCentavos: 6000,
        outrasTaxasCentavos: 2000,
        totalCentavos: 1100,
        pagamento: { ...c.retirada().pagamento, pagoCentavos: 1100 },
      },
      // Retirada não tem frete: sobra dinheiro sem explicação.
      {
        totalCentavos: 5800,
        pagamento: { ...c.retirada().pagamento, pagoCentavos: 5800 },
      },
    ] satisfies Partial<PedidoDeAplicativo>[])
      await recusado(
        registrarPedidoDeAplicativo(c.escopo, c.retirada(troca)),
        /contas do pedido não fecham/,
      );
    assert.equal(await c.vendas(), 0);
    assert.equal(await c.cards(), 0);
    assert.equal(await c.saldo(), 3);
    assert.equal(await c.movimentos(), 0);
  });
  test("caixa fechado", async () => {
    const c = await cenario({ abrir: false });
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, c.retirada()),
      /caixa está fechado/,
    );
    assert.equal(await c.vendas(), 0);
  });
  test("caixa aberto em outra unidade não serve", async () => {
    const c = await cenario({ abrir: false });
    const naOutra = (await contextoDeFundo(c.usuario.id, c.outra.id))!;
    await abrirCaixa(naOutra, {
      saldoInicialCentavos: 0,
      localEstoqueId: c.localOutra.id,
    });
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, c.retirada()),
      /caixa está fechado/,
    );
    const r = await aceito(
      registrarPedidoDeAplicativo(c.escopoOutra, c.retirada()),
    );
    assert.equal(await c.vendas(), 0);
    assert.equal(await db.pdvVenda.count({ where: c.escopoOutra }), 1);
    assert.deepEqual(await situacoesDasVendas(c.escopo, [r.vendaId]), []);
  });
  test("quem abriu o caixa perdeu o acesso", async () => {
    const c = await cenario();
    await db.acesso.update({
      where: { id: c.acesso.id },
      data: { status: "SUSPENSO" },
    });
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, c.retirada()),
      /Quem abriu o caixa não pode mais vender/,
    );
    assert.equal(await c.vendas(), 0);
  });
  test("produto desconhecido, opção inválida e grupo fora do limite", async () => {
    const c = await cenario();
    const item = c.retirada().itens[0];
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({ itens: [{ ...item, produtoId: "nao-existe" }] }),
      ),
      /não existe mais no catálogo/,
    );
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({ itens: [{ ...item, opcoes: ["cal", "inventada"] }] }),
      ),
      /Complemento indisponível/,
    );
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({ itens: [{ ...item, opcoes: ["cal", "cal"] }] }),
      ),
      /repetidos/,
    );
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({ itens: [{ ...item, opcoes: [] }] }),
      ),
      /Confira as opções de Escolha seu sabor/,
    );
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, c.retirada({ itens: [] })),
      /dado que o PDV não aceita/,
    );
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({ chave: "nao-e-uuid" }),
      ),
      /dado que o PDV não aceita/,
    );
    assert.equal(await c.vendas(), 0);
    assert.equal(await c.cards(), 0);
  });
  test("endereço que o PDV não lê, ou entrega sem endereço", async () => {
    const c = await cenario();
    const entrega = {
      modalidade: "ENTREGA",
      totalCentavos: 5800,
      pagamento: { ...c.retirada().pagamento, pagoCentavos: 5800 },
    } satisfies Partial<PedidoDeAplicativo>;
    await recusado(
      registrarPedidoDeAplicativo(
        c.escopo,
        c.retirada({
          ...entrega,
          entrega: {
            endereco: { ...c.endereco, uf: "XX" },
            freteCentavos: 700,
            prazoMinutos: 45,
          },
        }),
      ),
      /endereço do pedido não pôde ser lido/,
    );
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, c.retirada(entrega)),
      /endereço do pedido não pôde ser lido/,
    );
    assert.equal(await c.vendas(), 0);
  });
  test("estoque insuficiente: a mensagem é a do PDV e nada fica gravado", async () => {
    const c = await cenario();
    const auditorias = () => db.auditoria.count({ where: c.escopo });
    const antes = await auditorias();
    const pedido = c.retirada({
      itens: [
        { produtoId: c.refri.id, quantidade: 5, opcoes: [], observacao: "" },
      ],
      itensCentavos: 3000,
      totalCentavos: 3000,
      pagamento: { ...c.retirada().pagamento, pagoCentavos: 3000 },
    });
    await recusado(
      registrarPedidoDeAplicativo(c.escopo, pedido),
      /Estoque insuficiente de Lata fictícia/,
    );
    assert.equal(await c.vendas(), 0);
    assert.equal(await c.cards(), 0);
    assert.equal(await c.saldo(), 3);
    assert.equal(await c.movimentos(), 0);
    assert.equal(await auditorias(), antes);
    // Chegou estoque: o MESMO pedido, com a mesma chave, agora entra.
    await db.posicaoEstoque.updateMany({
      where: { unidadeId: c.unidade.id, localId: c.local.id },
      data: { quantidade: "10" },
    });
    await aceito(registrarPedidoDeAplicativo(c.escopo, pedido));
    assert.equal(await c.saldo(), 5);
    assert.equal(await c.vendas(), 1);
  });
});

test("o andamento segue o quadro, mostra o cancelamento e não cruza unidades", async () => {
  const c = await cenario();
  const pendente = {
    pagoCentavos: 0,
    pendenteCentavos: 5100,
    forma: "PIX",
    descricao: "Pix na retirada",
    trocoParaCentavos: null,
  } satisfies PedidoDeAplicativo["pagamento"];
  const a = await aceito(
    registrarPedidoDeAplicativo(c.escopo, c.retirada({ pagamento: pendente })),
  );
  const b = await aceito(
    registrarPedidoDeAplicativo(c.escopo, c.retirada({ pagamento: pendente })),
  );
  const ordenar = <T extends { vendaId: string }>(lista: T[]) =>
    [...lista].sort((x, y) => x.vendaId.localeCompare(y.vendaId));
  assert.deepEqual(
    ordenar(
      await situacoesDasVendas(c.escopo, [
        a.vendaId,
        b.vendaId,
        a.vendaId,
        randomUUID(),
      ]),
    ),
    ordenar([
      { vendaId: a.vendaId, status: "COZINHA", motivoCancelamento: null },
      { vendaId: b.vendaId, status: "COZINHA", motivoCancelamento: null },
    ]),
  );
  assert.deepEqual(await situacoesDasVendas(c.escopo, []), []);
  // Nem outra unidade da mesma organização, nem outra organização.
  assert.deepEqual(
    await situacoesDasVendas(c.escopoOutra, [a.vendaId, b.vendaId]),
    [],
  );
  const alheio = await cenario({ abrir: false });
  assert.deepEqual(await situacoesDasVendas(alheio.escopo, [a.vendaId]), []);
  assert.deepEqual(
    await situacoesDasVendas(
      { organizacaoId: alheio.org.id, unidadeId: c.unidade.id },
      [a.vendaId],
    ),
    [],
  );

  const card = await db.pdvPedido.findUniqueOrThrow({
    where: { vendaId: a.vendaId },
  });
  await moverPedido(c.ctx, {
    pedidoId: card.id,
    versao: card.versao,
    destino: "AGUARDANDO_COLETA",
  });
  assert.deepEqual(await situacoesDasVendas(c.escopo, [a.vendaId]), [
    {
      vendaId: a.vendaId,
      status: "AGUARDANDO_COLETA",
      motivoCancelamento: null,
    },
  ]);
  await cancelarVenda(c.ctx, {
    destinoEstoque: "PERDA",
    vendaId: b.vendaId,
    versaoFinanceira: 1,
    motivo: "Cliente desistiu no aplicativo",
  });
  assert.deepEqual(await situacoesDasVendas(c.escopo, [b.vendaId]), [
    {
      vendaId: b.vendaId,
      status: "CANCELADO",
      motivoCancelamento: "Cliente desistiu no aplicativo",
    },
  ]);
});
