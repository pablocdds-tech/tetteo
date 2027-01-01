import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import { GET as lerCardapio } from "@/app/api/opendelivery/[conexao]/v1/merchant/route";
import { POST as receberAviso } from "@/app/api/opendelivery/[conexao]/v1/newEvent/route";
import {
  responderCancelamentoPedidoOd,
  tentarDeNovoPedidoOd,
} from "@/app/api/opendelivery/_costura/equipe";
import { portasDoPdv } from "@/app/api/opendelivery/_costura/portas";
import { dadosDeExemplo } from "@/connectors/opendelivery/amostras";
import {
  contarPedidosOdDaEquipe,
  executarFilaOd,
  listarPedidosOdDaEquipe,
} from "@/connectors/opendelivery/fila";
import { chaveDaVenda } from "@/connectors/opendelivery/ids";
import type { EventoOd, PedidoOd } from "@/connectors/opendelivery/schemas";
import {
  criarConexaoOd,
  salvarLojaOd,
} from "@/connectors/opendelivery/servico";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { CHAVE_LOGO } from "@/modules/pdv/online/cardapio";
import type { ConfigLoja } from "@/modules/pdv/online/config";
import {
  salvarConfigOnline,
  salvarVitrine,
} from "@/modules/pdv/services/cardapio-online";
import {
  atribuirEntregador,
  salvarEntregador,
} from "@/modules/pdv/services/entregas";
import { abrirCaixa, salvarComplementos } from "@/modules/pdv/services/pdv";
import { moverPedido } from "@/modules/pdv/services/pedidos";
import { db } from "@/server/db";
import {
  iniciarSimuladorOd,
  type SimuladorOd,
} from "../../tests/opendelivery/simulador";

/**
 * OPEN DELIVERY DE PONTA A PONTA, COM BANCO DE VERDADE.
 *
 * O aplicativo é o simulador local (`tests/opendelivery/simulador.ts`), as
 * rotas são as de verdade, a fila é a de verdade e o PDV é o de verdade. Só
 * dados fictícios; nada sai para a internet.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");
// O endereço `http://127.0.0.1` do simulador só é aceito em teste. O
// `ambiente-de-teste.ts` já define isso; aqui fica garantido mesmo sem ele.
Object.assign(process.env, { NODE_ENV: "test" });

const TETTEO = "https://tetteo.example.test";
const simuladores: SimuladorOd[] = [];
before(async () => {
  // A fila trata todas as conexões ativas do banco: as que sobraram de outros
  // testes apontam para endereços que não existem e só atrasariam este.
  await db.openDeliveryConexao.updateMany({ data: { ativa: false } });
});
after(async () => {
  await Promise.all(simuladores.map((s) => s.parar()));
  await db.openDeliveryConexao.updateMany({ data: { ativa: false } });
  await db.$disconnect();
});

const config: ConfigLoja = {
  nome: "Pizzaria Fictícia",
  whatsapp: "5584999990000",
  endereco: "Rua Fictícia, 1",
  horarios: Array.from({ length: 7 }, () => ({
    aberto: true,
    abre: "00:00",
    fecha: "23:59",
  })),
  fechamentos: [],
  aceitaEntrega: true,
  aceitaRetirada: true,
  formas: ["PIX", "DINHEIRO", "CREDITO"],
  minimoCentavos: 0,
  retiradaMinutos: 30,
  destaques: [],
  categorias: [{ nome: "Pizzas", visivel: true }],
};

/** Uma organização com loja pronta, um aplicativo ligado e o simulador no ar. */
async function cenario({ abrir = true } = {}) {
  const slug = `opendelivery-test-${randomUUID()}`;
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug },
  });
  const unidade = await db.unidade.create({
    data: {
      organizacaoId: org.id,
      nome: "Loja fictícia",
      codigo: "OD",
      documento: "11222333000181",
    },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Caixa fictício",
      email: `${slug}@example.invalid`,
      status: "ATIVO",
    },
  });
  // O aceite automático age como quem abriu o caixa, lido do banco.
  const papel = await db.papel.create({
    data: {
      organizacaoId: org.id,
      nome: "Diretor fictício",
      permissoes: { create: [{ chave: "*" }] },
    },
  });
  await db.acesso.create({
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
  await salvarConfigOnline(ctx, { versao: 0, config });
  const logo = await db.arquivo.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      caminho: `2026/12/${randomUUID()}.webp`,
      tipo: "image/webp",
      tamanho: 1,
      nomeOriginal: "logo",
      permissaoLeitura: "pdv.ver",
      entidade: "PdvVitrine",
    },
  });
  await salvarVitrine(ctx, { chave: CHAVE_LOGO, arquivoId: logo.id });
  const abrirOCaixa = () =>
    abrirCaixa(ctx, { saldoInicialCentavos: 0, localEstoqueId: local.id });
  if (abrir) await abrirOCaixa();

  const { merchantId } = await salvarLojaOd(ctx, dadosDeExemplo);
  const simulador = await iniciarSimuladorOd({ merchantId });
  simuladores.push(simulador);
  const conexao = await criarConexaoOd(ctx, {
    nome: "Aplicativo Fictício",
    appId: simulador.appId,
    baseUrl: simulador.baseUrl,
    clientId: simulador.clientId,
    clientSecret: simulador.clientSecret,
  });
  const escopo = { organizacaoId: org.id, unidadeId: unidade.id };
  const rota = `${TETTEO}/api/opendelivery/${conexao.id}/v1`;
  const params = { params: Promise.resolve({ conexao: conexao.id }) };

  /** Entrega de uma pizza de calabresa (R$ 48,00) mais R$ 7,00 de frete, paga no aplicativo. */
  const novoPedido = (mudancas: Partial<PedidoOd> = {}) =>
    simulador.criarPedido({
      items: [
        {
          id: randomUUID(),
          name: "Pizza grande",
          externalCode: pizza.id,
          unit: "UN",
          quantity: 1,
          unitPrice: { value: 0, currency: "BRL" },
          totalPrice: { value: 48, currency: "BRL" },
          options: [
            {
              id: randomUUID(),
              name: "Calabresa",
              externalCode: "cal",
              unit: "UN",
              quantity: 1,
              unitPrice: { value: 48, currency: "BRL" },
              totalPrice: { value: 48, currency: "BRL" },
            },
          ],
        },
      ],
      otherFees: [
        {
          name: "Taxa de entrega",
          type: "DELIVERY_FEE",
          receivedBy: "MERCHANT",
          price: { value: 7, currency: "BRL" },
        },
      ],
      total: {
        itemsPrice: { value: 48, currency: "BRL" },
        otherFees: { value: 7, currency: "BRL" },
        discount: { value: 0, currency: "BRL" },
        orderAmount: { value: 55, currency: "BRL" },
      },
      payments: {
        prepaid: 55,
        pending: 0,
        methods: [
          { value: 55, currency: "BRL", type: "PREPAID", method: "CREDIT" },
        ],
      },
      delivery: {
        deliveredBy: "MERCHANT",
        deliveryAddress: {
          country: "BR",
          state: "SP",
          city: "São Paulo",
          district: "Bela Vista",
          street: "Avenida Inventada",
          number: "1500",
          complement: "Apto 42",
          reference: "Portão azul",
          postalCode: "01310-100",
        },
        estimatedDeliveryDateTime: new Date(
          Date.now() + 45 * 60_000,
        ).toISOString(),
      },
      sendDelivered: true,
      ...mudancas,
    });
  const avisar = (evento: EventoOd) =>
    receberAviso(
      simulador.requisicaoDeAviso(`${rota}/newEvent`, evento),
      params,
    );
  const passar = () => executarFilaOd(portasDoPdv);
  const pedidoDe = (orderId: string) =>
    db.openDeliveryPedido.findUniqueOrThrow({
      where: { conexaoId_orderId: { conexaoId: conexao.id, orderId } },
    });
  const lerMerchant = (chave: string) =>
    lerCardapio(
      new Request(`${rota}/merchant`, { headers: { "X-API-KEY": chave } }),
      params,
    );
  /** Cria o pedido no aplicativo, avisa o Tetteo e roda a fila uma vez. */
  async function receber(mudancas: Partial<PedidoOd> = {}) {
    const order = novoPedido(mudancas);
    const resposta = await avisar(simulador.evento("CREATED", order.id));
    assert.equal(resposta.status, 204);
    await passar();
    return { order, pedido: await pedidoDe(order.id) };
  }
  return {
    ctx,
    org,
    unidade,
    pizza,
    escopo,
    simulador,
    conexao,
    rota,
    params,
    merchantId,
    novoPedido,
    avisar,
    passar,
    pedidoDe,
    lerMerchant,
    receber,
    abrirOCaixa,
  };
}

test("Open Delivery: cardápio pela chave, pedido vira venda e o aplicativo ouve cada etapa", async () => {
  const c = await cenario();

  // 1. O cardápio sai só para quem tem a chave de leitura desta conexão.
  const cardapio = await c.lerMerchant(c.conexao.apiKey);
  assert.equal(cardapio.status, 200);
  assert.equal(cardapio.headers.get("cache-control"), "no-store");
  const merchant = (await cardapio.json()) as {
    id: string;
    items: { externalCode: string }[];
    basicInfo: { logoImage: { URL: string } };
  };
  assert.equal(merchant.id, c.merchantId);
  assert.ok(merchant.items.some((item) => item.externalCode === c.pizza.id));
  assert.ok(merchant.items.some((item) => item.externalCode === "cal"));
  assert.match(
    merchant.basicInfo.logoImage.URL,
    new RegExp(`/api/opendelivery/${c.conexao.id}/foto/[a-z0-9]+$`),
  );
  assert.equal((await c.lerMerchant("chave-errada-".repeat(4))).status, 401);
  assert.equal((await c.lerMerchant("")).status, 401);

  // 2. Aviso assinado: 204; a fila cria a venda e confirma no aplicativo.
  const { order, pedido } = await c.receber();
  assert.equal(pedido.estado, "ACEITO");
  assert.ok(pedido.vendaId);
  const venda = await db.pdvVenda.findFirstOrThrow({
    where: { ...c.escopo, id: pedido.vendaId! },
  });
  assert.equal(venda.totalCentavos, 5500);
  assert.equal(venda.freteCentavos, 700);
  assert.equal(venda.modalidade, "ENTREGA");
  assert.equal(venda.chave, chaveDaVenda(c.conexao.id, order.id));
  assert.deepEqual(c.simulador.acoes(order.id), ["confirm"]);
  assert.equal(await contarPedidosOdDaEquipe(c.escopo), 0);

  // 3. Pronto, saiu e entregue no PDV: o aplicativo ouve os três, em ordem.
  const card = () =>
    db.pdvPedido.findUniqueOrThrow({ where: { vendaId: pedido.vendaId! } });
  const mover = async (
    destino: "AGUARDANDO_COLETA" | "SAIU_ENTREGA" | "ENTREGUE",
  ) => {
    const atual = await card();
    await moverPedido(c.ctx, {
      pedidoId: atual.id,
      versao: atual.versao,
      destino,
    });
    await c.passar();
  };
  await mover("AGUARDANDO_COLETA");
  assert.deepEqual(c.simulador.acoes(order.id), ["confirm", "readyForPickup"]);
  const entregador = await salvarEntregador(c.ctx, {
    id: randomUUID(),
    versao: 0,
    nome: "Entregador fictício",
    telefone: "",
    ativo: true,
  });
  const antes = await card();
  await atribuirEntregador(c.ctx, {
    pedidoId: antes.id,
    versaoPedido: antes.versao,
    entregadorId: entregador.id,
  });
  await mover("SAIU_ENTREGA");
  await mover("ENTREGUE");
  assert.deepEqual(c.simulador.acoes(order.id), [
    "confirm",
    "readyForPickup",
    "dispatch",
    "delivered",
  ]);
  assert.equal((await c.pedidoDe(order.id)).estado, "CONCLUIDO");
  // O Tetteo buscou o pedido no endereço da conexão, com token, uma vez só.
  assert.equal(
    c.simulador
      .chamadas()
      .filter((ch) => ch.metodo === "GET" && ch.orderId === order.id).length,
    1,
  );
});

test("Open Delivery: aviso adulterado é recusado e aviso repetido não duplica a venda", async () => {
  const c = await cenario();

  // 4. Assinatura que não confere: 401 e nada gravado.
  const alvo = c.novoPedido();
  const evento = c.simulador.evento("CREATED", alvo.id);
  const adulterado = await receberAviso(
    c.simulador.requisicaoDeAviso(`${c.rota}/newEvent`, evento, {
      adulterar: (corpo) => corpo.replace("CREATED", "CANCELLED"),
    }),
    c.params,
  );
  assert.equal(adulterado.status, 401);
  const semLoja = await receberAviso(
    c.simulador.requisicaoDeAviso(`${c.rota}/newEvent`, evento, {
      merchantId: `00000000000000-${randomUUID()}`,
    }),
    c.params,
  );
  assert.equal(semLoja.status, 401);
  assert.equal(
    await db.openDeliveryEvento.count({ where: { conexaoId: c.conexao.id } }),
    0,
  );
  await c.passar();
  assert.equal(await db.pdvVenda.count({ where: c.escopo }), 0);

  // 5. O mesmo evento duas vezes, e depois outro evento do mesmo pedido.
  assert.equal((await c.avisar(evento)).status, 204);
  assert.equal((await c.avisar(evento)).status, 204);
  assert.equal(
    await db.openDeliveryEvento.count({ where: { conexaoId: c.conexao.id } }),
    1,
  );
  await c.passar();
  assert.equal(
    (await c.avisar(c.simulador.evento("CREATED", alvo.id))).status,
    204,
  );
  await c.passar();
  await c.passar();
  assert.equal(await db.pdvVenda.count({ where: c.escopo }), 1);
  assert.equal(
    await db.openDeliveryPedido.count({ where: { conexaoId: c.conexao.id } }),
    1,
  );
  assert.deepEqual(c.simulador.acoes(alvo.id), ["confirm"]);
});

test("Open Delivery: com o caixa fechado o pedido espera a equipe e entra ao tentar de novo", async () => {
  const c = await cenario({ abrir: false });

  // 6. Sem caixa aberto não há venda: o pedido vai para o painel com o motivo.
  const { order, pedido } = await c.receber();
  assert.equal(pedido.estado, "AGUARDANDO_EQUIPE");
  assert.match(pedido.motivo ?? "", /caixa está fechado/i);
  assert.equal(pedido.vendaId, null);
  assert.equal(await db.pdvVenda.count({ where: c.escopo }), 0);
  assert.deepEqual(c.simulador.acoes(order.id), []);
  const painel = await listarPedidosOdDaEquipe(c.escopo);
  assert.deepEqual(
    painel.map((p) => p.id),
    [pedido.id],
  );
  // O painel não leva dado do cliente.
  assert.ok(!JSON.stringify(painel).includes("Fulana"));
  assert.ok(!JSON.stringify(painel).includes("Avenida Inventada"));
  assert.equal(await contarPedidosOdDaEquipe(c.escopo), 1);

  await c.abrirOCaixa();
  await tentarDeNovoPedidoOd(c.ctx, pedido.id);
  await c.passar();
  const aceito = await c.pedidoDe(order.id);
  assert.equal(aceito.estado, "ACEITO");
  assert.ok(aceito.vendaId);
  assert.deepEqual(c.simulador.acoes(order.id), ["confirm"]);
  assert.equal(await contarPedidosOdDaEquipe(c.escopo), 0);
  assert.equal(
    await db.auditoria.count({
      where: { entidade: "OpenDeliveryPedido", entidadeId: pedido.id },
    }),
    1,
  );
});

test("Open Delivery: o aplicativo pede o cancelamento e a equipe aceita", async () => {
  const c = await cenario();

  // 7. Pedido aceito; o aplicativo pede para cancelar; a equipe decide.
  const { order, pedido } = await c.receber();
  assert.equal(pedido.estado, "ACEITO");
  assert.equal(
    (await c.avisar(c.simulador.evento("ORDER_CANCELLATION_REQUEST", order.id)))
      .status,
    204,
  );
  await c.passar();
  const pedindo = await listarPedidosOdDaEquipe(c.escopo);
  assert.deepEqual(
    pedindo.map((p) => [p.id, p.cancelamentoPedido]),
    [[pedido.id, true]],
  );
  // Ainda nada foi dito ao aplicativo além da confirmação.
  assert.deepEqual(c.simulador.acoes(order.id), ["confirm"]);

  await responderCancelamentoPedidoOd(c.ctx, pedido.id, true, {
    destino: "DEVOLVER",
  });
  const venda = await db.pdvVenda.findFirstOrThrow({
    where: { ...c.escopo, id: pedido.vendaId! },
  });
  assert.equal(venda.status, "CANCELADA");
  // O motivo do cancelamento da venda não leva dado do cliente.
  assert.match(venda.motivoCancelamento ?? "", /Aplicativo Fictício/);
  assert.ok(!(venda.motivoCancelamento ?? "").includes("Fulana"));
  await c.passar();
  assert.deepEqual(c.simulador.acoes(order.id), [
    "confirm",
    "acceptCancellation",
  ]);
  const fim = await c.pedidoDe(order.id);
  assert.equal(fim.estado, "CANCELADO_APP");
  assert.equal(fim.cancelamentoPedido, false);
  // Resolvido: sai do painel e para de tocar o aviso.
  assert.deepEqual(await listarPedidosOdDaEquipe(c.escopo), []);
  assert.equal(await contarPedidosOdDaEquipe(c.escopo), 0);
  await c.passar();
  assert.equal(
    c.simulador.acoes(order.id).filter((a) => a === "acceptCancellation")
      .length,
    1,
  );
});

test("Open Delivery: a chave e a conexão de uma loja não leem o cardápio de outra", async () => {
  const a = await cenario();
  const b = await cenario();

  // 8. Chave trocada entre as conexões: recusada nos dois sentidos.
  assert.equal((await a.lerMerchant(b.conexao.apiKey)).status, 401);
  assert.equal((await b.lerMerchant(a.conexao.apiKey)).status, 401);
  const deB = await b.lerMerchant(b.conexao.apiKey);
  assert.equal(deB.status, 200);
  const texto = await deB.text();
  assert.ok(texto.includes(b.pizza.id));
  assert.ok(!texto.includes(a.pizza.id));
  assert.ok(!texto.includes(a.merchantId));
  assert.ok(!texto.includes(a.conexao.id));

  // Aviso do aplicativo de A, assinado com o segredo de A, na rota de B.
  const pedidoDeA = a.novoPedido();
  const cruzado = await receberAviso(
    a.simulador.requisicaoDeAviso(
      `${b.rota}/newEvent`,
      a.simulador.evento("CREATED", pedidoDeA.id),
    ),
    b.params,
  );
  assert.equal(cruzado.status, 401);
  assert.equal(
    await db.openDeliveryEvento.count({ where: { conexaoId: b.conexao.id } }),
    0,
  );
  // O painel de uma loja não mostra nada da outra.
  await a.receber();
  assert.deepEqual(await listarPedidosOdDaEquipe(b.escopo), []);
  assert.equal(await db.pdvVenda.count({ where: b.escopo }), 0);
});
