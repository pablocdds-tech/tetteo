import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import type {
  PedidoDeAplicativo,
  ResultadoPedidoDeAplicativo,
  SituacaoDaVenda,
} from "@/lib/pedido-aplicativo";
import { db } from "@/server/db";
import { dadosDeExemplo, pedidoDeExemplo } from "./amostras";
import {
  contarPedidosOdDaEquipe,
  executarFilaOd,
  listarPedidosOdDaEquipe,
  pedidoOdDaVenda,
  processarConexaoOd,
  recusarOd,
  responderCancelamentoOd,
  tentarDeNovoOd,
  type PortasOd,
} from "./fila";
import { receberEventoOd, responderMerchantOd } from "./recebimento";
import { assinaturaOd } from "./seguranca";
import {
  criarConexaoOd,
  listarConexoesOd,
  removerConexaoOd,
  salvarLojaOd,
  trocarApiKeyOd,
} from "./servico";

/**
 * OPEN DELIVERY COM BANCO DE VERDADE.
 *
 * O aplicativo é um `fetch` falso e o PDV são duas portas falsas: o que se
 * prova aqui é a caixa de entrada, a concessão, os estados do pedido, a caixa
 * de saída e o isolamento entre unidades.
 */

const BASE = "https://aplicativo.example.test/od";
const SEGREDO_A = "segredo-ficticio-a-".repeat(3);
const SEGREDO_B = "segredo-ficticio-b-".repeat(3);

type Unidade = {
  ctx: ContextoSessao;
  escopo: { organizacaoId: string; unidadeId: string };
  merchantId: string;
  conexaoId: string;
  apiKey: string;
  segredo: string;
};
let a: Unidade;
let b: Unidade;

/** O aplicativo falso: pedidos que ele conhece e o que recebeu do Tetteo. */
const aplicativo = {
  pedidos: new Map<string, unknown>(),
  recebidas: [] as { caminho: string; corpo: unknown }[],
  tokens: 0,
  fila: [] as unknown[],
  confirmados: [] as unknown[],
  status: new Map<string, number>(),
};
const buscar = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  assert.equal(url.origin, new URL(BASE).origin);
  assert.equal(init?.redirect, "manual");
  const caminho = url.pathname.replace(/^\/od/, "");
  if (caminho === "/oauth/token") {
    aplicativo.tokens++;
    return Response.json({
      access_token: `token-ficticio-${aplicativo.tokens}`,
      token_type: "bearer",
      expires_in: 3600,
    });
  }
  assert.match(
    new Headers(init?.headers).get("authorization") ?? "",
    /^Bearer token-ficticio-\d+$/,
  );
  if (caminho === "/v1/events:polling")
    return aplicativo.fila.length
      ? Response.json(aplicativo.fila)
      : new Response(null, { status: 204 });
  if (caminho === "/v1/events/acknowledgment") {
    aplicativo.confirmados.push(
      ...(JSON.parse(String(init?.body)) as unknown[]),
    );
    aplicativo.fila = [];
    return new Response(null, { status: 202 });
  }
  const [, orderId, acao] =
    /^\/v1\/orders\/([^/]+)(?:\/(\w+))?$/.exec(caminho) ?? [];
  if (!acao) {
    const pedido = aplicativo.pedidos.get(orderId);
    return pedido
      ? Response.json(pedido)
      : Response.json({ title: "não encontrado" }, { status: 404 });
  }
  const forcado = aplicativo.status.get(acao);
  if (forcado) return new Response(null, { status: forcado });
  aplicativo.recebidas.push({
    caminho: `${orderId}/${acao}`,
    corpo: init?.body ? JSON.parse(String(init.body)) : null,
  });
  return new Response(null, { status: 202 });
}) as typeof fetch;

/** O PDV falso. */
const pdv = {
  aceitos: [] as { unidadeId: string; pedido: PedidoDeAplicativo }[],
  resposta: null as null | ResultadoPedidoDeAplicativo | Error,
  situacoes: new Map<string, SituacaoDaVenda>(),
};
const portas: PortasOd = {
  async aceitar(escopo, pedido) {
    if (pdv.resposta instanceof Error) throw pdv.resposta;
    if (pdv.resposta) return pdv.resposta;
    pdv.aceitos.push({ unidadeId: escopo.unidadeId, pedido });
    // A chave é a identidade da venda: repetir devolve a mesma.
    return { ok: true, vendaId: `venda-${pedido.chave}`, numero: 17 };
  },
  async situacoes(_escopo, vendaIds) {
    return vendaIds.flatMap((id) => {
      const situacao = pdv.situacoes.get(id);
      return situacao ? [situacao] : [];
    });
  },
};

function contexto(
  organizacao: { id: string; nome: string },
  usuario: { id: string; nome: string; email: string },
  unidade: { id: string; nome: string; codigo: string },
  permissoes = ["*"],
): ContextoSessao {
  return {
    usuario: { ...usuario, avatarUrl: null },
    organizacao,
    unidadesVisiveis: [unidade],
    unidadeAtiva: unidade,
    podeVerRedeInteira: false,
    permissoes: new Set(permissoes),
    ehDiretor: permissoes.includes("*"),
  };
}
async function montarUnidade(
  ctx: ContextoSessao,
  segredo: string,
  nome: string,
) {
  const { merchantId } = await salvarLojaOd(ctx, dadosDeExemplo);
  const { id, apiKey } = await criarConexaoOd(ctx, {
    nome,
    baseUrl: `${BASE}/`,
    clientId: "cliente-ficticio",
    clientSecret: segredo,
  });
  return {
    ctx,
    escopo: {
      organizacaoId: ctx.organizacao.id,
      unidadeId: ctx.unidadeAtiva!.id,
    },
    merchantId,
    conexaoId: id,
    apiKey,
    segredo,
  };
}

/** Um pedido novo no aplicativo falso, para a loja da unidade. */
function novoPedido(
  u: Unidade,
  mudancas: Parameters<typeof pedidoDeExemplo>[0] = {},
) {
  const id = randomUUID();
  const pedido = pedidoDeExemplo({
    id,
    merchant: { id: u.merchantId, name: "Loja fictícia" },
    ...mudancas,
  });
  aplicativo.pedidos.set(id, pedido);
  return id;
}
function aviso(
  u: Unidade,
  orderId: string,
  eventType = "CREATED",
  opcoes: {
    eventId?: string;
    segredo?: string;
    merchantId?: string;
    corpo?: string;
  } = {},
) {
  const corpo =
    opcoes.corpo ??
    JSON.stringify({
      eventId: opcoes.eventId ?? randomUUID(),
      eventType,
      orderId,
      orderURL: `https://endereco-que-nao-deve-ser-usado.example/${orderId}`,
      createdAt: new Date().toISOString(),
    });
  return new Request(
    `https://tetteo.example.test/api/opendelivery/${u.conexaoId}/v1/newEvent`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-id": randomUUID(),
        "x-app-merchantid": opcoes.merchantId ?? u.merchantId,
        "x-app-signature": assinaturaOd(
          Buffer.from(corpo),
          opcoes.segredo ?? u.segredo,
        ),
      },
      body: corpo,
    },
  );
}
const avisar = async (u: Unidade, orderId: string, tipo = "CREATED") => {
  const resposta = await receberEventoOd(aviso(u, orderId, tipo), u.conexaoId);
  assert.equal(resposta.status, 204);
};
const passar = (u: Unidade) => processarConexaoOd(u.conexaoId, portas, buscar);
const pedidoDe = (u: Unidade, orderId: string) =>
  db.openDeliveryPedido.findUniqueOrThrow({
    where: { conexaoId_orderId: { conexaoId: u.conexaoId, orderId } },
    include: { acoes: { orderBy: [{ criadoEm: "asc" }, { id: "asc" }] } },
  });
const situacao = (
  vendaId: string,
  status: SituacaoDaVenda["status"],
  motivo?: string,
) =>
  pdv.situacoes.set(vendaId, {
    vendaId,
    status,
    motivoCancelamento: motivo ?? null,
  });
const enviadas = () => aplicativo.recebidas.map((r) => r.caminho.split("/")[1]);

before(() => {
  const url = new URL(process.env.DATABASE_URL || "");
  if (
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !url.pathname.includes("_test")
  )
    throw new Error("Use exclusivamente um banco local _test.");
  process.env.OPENDELIVERY_ENCRYPTION_KEY = "ab".repeat(32);
});
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE "organizacao", "usuario" CASCADE');
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: "od-rede-test" },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Operador fictício",
      email: "od@exemplo.test",
      status: "ATIVO",
    },
  });
  const ua = await db.unidade.create({
    data: {
      organizacaoId: org.id,
      nome: "Matriz fictícia",
      codigo: "A",
      documento: "11.222.333/0001-81",
    },
  });
  const ub = await db.unidade.create({
    data: {
      organizacaoId: org.id,
      nome: "Filial fictícia",
      codigo: "B",
      documento: "11222333000262",
    },
  });
  a = await montarUnidade(
    contexto(org, usuario, ua),
    SEGREDO_A,
    "Aplicativo A",
  );
  b = await montarUnidade(
    contexto(org, usuario, ub),
    SEGREDO_B,
    "Aplicativo B",
  );
  aplicativo.pedidos.clear();
  aplicativo.recebidas = [];
  aplicativo.tokens = 0;
  aplicativo.fila = [];
  aplicativo.confirmados = [];
  aplicativo.status.clear();
  pdv.aceitos = [];
  pdv.resposta = null;
  pdv.situacoes.clear();
});
after(async () => {
  await db.$disconnect();
});

test("configuração: identidade da loja, segredos fora da tela e permissão", async () => {
  assert.match(a.merchantId, /^11222333000181-[0-9a-f-]{36}$/);
  // Salvar de novo não troca a identidade.
  assert.equal(
    (await salvarLojaOd(a.ctx, dadosDeExemplo)).merchantId,
    a.merchantId,
  );
  const tela = JSON.stringify(await listarConexoesOd(a.ctx));
  assert.ok(!tela.includes(SEGREDO_A) && !tela.includes(a.apiKey));
  assert.ok(!/Cifrad|apiKeyHash/.test(tela));
  const linha = await db.openDeliveryConexao.findUniqueOrThrow({
    where: { id: a.conexaoId },
  });
  assert.ok(!linha.clientSecretCifrado.includes(SEGREDO_A));
  assert.notEqual(linha.apiKeyHash, a.apiKey);
  assert.equal(linha.baseUrl, BASE);
  const auditoria = JSON.stringify(await db.auditoria.findMany());
  assert.ok(!auditoria.includes(SEGREDO_A) && !auditoria.includes(a.apiKey));

  const semPermissao = contexto(
    a.ctx.organizacao,
    a.ctx.usuario,
    a.ctx.unidadeAtiva!,
    ["pdv.vender"],
  );
  await assert.rejects(listarConexoesOd(semPermissao), /permissão/);
  await assert.rejects(
    criarConexaoOd(a.ctx, {
      nome: "Interno",
      baseUrl: "https://10.0.0.5/od",
      clientId: "x",
      clientSecret: "y",
    }),
    /endereço https público/,
  );
  await assert.rejects(
    criarConexaoOd(a.ctx, {
      nome: "Aplicativo A",
      baseUrl: BASE,
      clientId: "x",
      clientSecret: "y",
    }),
    /Já existe/,
  );
  // A unidade B não mexe na conexão da A.
  await assert.rejects(trocarApiKeyOd(b.ctx, a.conexaoId), /não encontrada/);
  await assert.rejects(removerConexaoOd(b.ctx, a.conexaoId), /não encontrada/);

  // Cardápio: a chave antiga para de valer quando é trocada.
  const montar = async () => ({ ok: false as const, faltas: ["teste"] });
  const ler = (chave: string) =>
    responderMerchantOd(
      new Request("https://tetteo.example.test/x", {
        headers: { "x-api-key": chave },
      }),
      a.conexaoId,
      montar,
    );
  assert.equal((await ler(a.apiKey)).status, 503);
  assert.equal((await ler(b.apiKey)).status, 401);
  const nova = await trocarApiKeyOd(a.ctx, a.conexaoId);
  assert.equal((await ler(a.apiKey)).status, 401);
  assert.equal((await ler(nova.apiKey)).status, 503);
});

test("aviso assinado entra; adulterado, de outra loja ou com outro segredo não", async () => {
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  const recusados = [
    aviso(a, orderId, "CREATED", { segredo: SEGREDO_B }),
    aviso(a, orderId, "CREATED", { merchantId: b.merchantId }),
    // Assinado pela unidade B (segredo e loja dela), entregue na conexão da A.
    aviso(b, orderId),
  ];
  for (const request of recusados)
    assert.equal((await receberEventoOd(request, a.conexaoId)).status, 401);
  // Corpo trocado depois de assinado.
  const original = JSON.stringify({
    eventId: randomUUID(),
    eventType: "CREATED",
    orderId,
    createdAt: new Date().toISOString(),
  });
  const adulterado = new Request(
    `https://tetteo.example.test/api/opendelivery/${a.conexaoId}/v1/newEvent`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-app-merchantid": a.merchantId,
        "x-app-signature": assinaturaOd(Buffer.from(original), SEGREDO_A),
      },
      body: original.replace("CREATED", "CANCELLED"),
    },
  );
  assert.equal((await receberEventoOd(adulterado, a.conexaoId)).status, 401);
  assert.equal(
    (await receberEventoOd(aviso(a, orderId), randomUUID())).status,
    401,
  );
  assert.equal(await db.openDeliveryEvento.count(), 1);
  assert.equal(await db.openDeliveryEvento.count({ where: b.escopo }), 0);
});

test("o mesmo evento entregue em paralelo vira uma linha só, sempre com 204", async () => {
  const orderId = novoPedido(a);
  const eventId = randomUUID();
  const respostas = await Promise.all(
    Array.from({ length: 6 }, () =>
      receberEventoOd(aviso(a, orderId, "CREATED", { eventId }), a.conexaoId),
    ),
  );
  assert.ok(
    respostas.every((r) => r.status === 204),
    `Status concorrentes: ${respostas.map((r) => r.status).join(",")}`,
  );
  assert.equal(await db.openDeliveryEvento.count(), 1);
  // Duas passagens ao mesmo tempo: a concessão deixa só uma trabalhar.
  await Promise.all([passar(a), passar(a)]);
  await passar(a);
  assert.equal(await db.openDeliveryPedido.count(), 1);
  assert.equal(pdv.aceitos.length, 1);
  assert.deepEqual(enviadas(), ["confirm"]);
});

test("pedido criado é aceito pelo PDV e confirmado no aplicativo", async () => {
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  await passar(a);
  const pedido = await pedidoDe(a, orderId);
  assert.equal(pedido.estado, "ACEITO");
  assert.equal(pedido.statusEnviado, "COZINHA");
  assert.equal(pedido.displayId, "A123");
  assert.ok(pedido.vendaId?.startsWith("venda-"));
  // O detalhe guarda o cliente, cifrado; o resumo não guarda.
  assert.ok(!pedido.detalheCifrado.includes("Fulana"));
  const resumo = JSON.stringify(pedido.resumo);
  for (const dado of ["Fulana", "98888", "Avenida Inventada", "Interfone"])
    assert.ok(!resumo.includes(dado));
  assert.equal(pdv.aceitos.length, 1);
  const { pedido: recebido, unidadeId } = pdv.aceitos[0];
  assert.equal(unidadeId, a.escopo.unidadeId);
  assert.equal(recebido.origem, "Aplicativo A");
  assert.equal(recebido.totalCentavos, 7239);
  assert.equal(recebido.cliente.nome, "Fulana de Teste");
  assert.equal(pedido.vendaId, `venda-${recebido.chave}`);
  // A confirmação saiu na mesma passagem, com o número da venda.
  assert.equal(aplicativo.recebidas.length, 1);
  assert.equal(aplicativo.recebidas[0].caminho, `${orderId}/confirm`);
  const corpo = aplicativo.recebidas[0].corpo as Record<string, unknown>;
  assert.equal(corpo.orderExternalCode, "17");
  assert.equal(corpo.preparationTime, 40);
  assert.ok(!Number.isNaN(Date.parse(String(corpo.createdAt))));
  assert.deepEqual(
    pedido.acoes.map((x) => [x.tipo, x.estado]),
    [["CONFIRM", "ENVIADA"]],
  );
  const conexao = await db.openDeliveryConexao.findUniqueOrThrow({
    where: { id: a.conexaoId },
  });
  assert.equal(conexao.concessaoDono, null);
  assert.equal(conexao.concessaoAte, null);
  assert.equal(conexao.ultimoErro, null);
  assert.ok(
    conexao.tokenCifrado && !conexao.tokenCifrado.includes("token-ficticio"),
  );
  assert.deepEqual(await pedidoOdDaVenda(a.escopo, pedido.vendaId!), {
    id: pedido.id,
    aplicativo: "Aplicativo A",
    displayId: "A123",
    estado: "ACEITO",
    cancelamentoPedido: false,
  });
  // Mais passagens e o mesmo evento de novo não repetem nada; token reaproveitado.
  await passar(a);
  await executarFilaOd(portas, buscar);
  assert.equal(pdv.aceitos.length, 1);
  assert.equal(aplicativo.recebidas.length, 1);
  assert.equal(aplicativo.tokens, 1);
  const auditoria = JSON.stringify(await db.auditoria.findMany());
  assert.ok(!auditoria.includes("Fulana"));
});

test("PDV que recusa manda o pedido para a equipe; tentar de novo e recusar", async () => {
  pdv.resposta = { ok: false, motivo: "O caixa está fechado." };
  const primeiro = novoPedido(a);
  const segundo = novoPedido(a, { displayId: "B456" });
  await avisar(a, primeiro);
  await avisar(a, segundo);
  await passar(a);
  assert.equal((await pedidoDe(a, primeiro)).estado, "AGUARDANDO_EQUIPE");
  assert.equal(aplicativo.recebidas.length, 0);
  const painel = await listarPedidosOdDaEquipe(a.escopo);
  assert.equal(painel.length, 2);
  assert.equal(await contarPedidosOdDaEquipe(a.escopo), 2);
  assert.equal(painel[0].motivo, "O caixa está fechado.");
  assert.equal(painel[0].aplicativo, "Aplicativo A");
  assert.ok(!JSON.stringify(painel).includes("Fulana"));
  // Não fica tentando sozinho.
  await passar(a);
  assert.equal((await pedidoDe(a, primeiro)).estado, "AGUARDANDO_EQUIPE");

  // O caixa abriu: tentar de novo aceita.
  pdv.resposta = null;
  const idPrimeiro = (await pedidoDe(a, primeiro)).id;
  await tentarDeNovoOd(a.escopo, idPrimeiro);
  assert.equal((await pedidoDe(a, primeiro)).estado, "RECEBIDO");
  await passar(a);
  assert.equal((await pedidoDe(a, primeiro)).estado, "ACEITO");
  await assert.rejects(tentarDeNovoOd(a.escopo, idPrimeiro), /não está mais/);

  // O outro é recusado: o aplicativo recebe o pedido de cancelamento.
  const idSegundo = (await pedidoDe(a, segundo)).id;
  await recusarOd(a.escopo, idSegundo, "Sem o item hoje", "UNAVAILABLE_ITEM");
  await passar(a);
  const recusado = await pedidoDe(a, segundo);
  assert.equal(recusado.estado, "RECUSADO");
  assert.equal(recusado.vendaId, null);
  assert.deepEqual(
    aplicativo.recebidas.map((r) => r.caminho),
    [`${primeiro}/confirm`, `${segundo}/requestCancellation`],
  );
  assert.deepEqual(aplicativo.recebidas[1].corpo, {
    reason: "Sem o item hoje",
    code: "UNAVAILABLE_ITEM",
    mode: "MANUAL",
  });
  assert.equal(await contarPedidosOdDaEquipe(a.escopo), 0);
});

test("pedido que não cabe no PDV e falha do PDV não se perdem", async () => {
  // Adicional repetido: vai para a equipe sem nem chamar o PDV.
  const exemplo = pedidoDeExemplo();
  const repetido = novoPedido(a, {
    items: [
      {
        ...exemplo.items[0],
        options: [{ ...exemplo.items[0].options![0], quantity: 2 }],
      },
    ],
  });
  await avisar(a, repetido);
  await passar(a);
  const parado = await pedidoDe(a, repetido);
  assert.equal(parado.estado, "AGUARDANDO_EQUIPE");
  assert.match(parado.motivo ?? "", /adicional repetido/);
  assert.equal(pdv.aceitos.length, 0);

  // O PDV quebrou: o pedido fica RECEBIDO e a próxima passagem tenta de novo.
  pdv.resposta = new Error("Fulana de Teste não pôde ser gravada");
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  await passar(a);
  assert.equal((await pedidoDe(a, orderId)).estado, "RECEBIDO");
  const conexao = await db.openDeliveryConexao.findUniqueOrThrow({
    where: { id: a.conexaoId },
  });
  assert.equal(conexao.ultimoErro, "aceite");
  assert.equal(conexao.concessaoDono, null);
  pdv.resposta = null;
  await passar(a);
  assert.equal((await pedidoDe(a, orderId)).estado, "ACEITO");
  assert.equal(
    (
      await db.openDeliveryConexao.findUniqueOrThrow({
        where: { id: a.conexaoId },
      })
    ).ultimoErro,
    null,
  );
});

test("andamento da venda sai para o aplicativo na ordem: pronto, saiu, entregue", async () => {
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  await passar(a);
  const vendaId = (await pedidoDe(a, orderId)).vendaId!;
  situacao(vendaId, "COZINHA");
  await passar(a);
  assert.deepEqual(enviadas(), ["confirm"]);
  situacao(vendaId, "AGUARDANDO_COLETA");
  await passar(a);
  situacao(vendaId, "SAIU_ENTREGA");
  await passar(a);
  assert.equal((await pedidoDe(a, orderId)).estado, "ACEITO");
  situacao(vendaId, "ENTREGUE");
  await passar(a);
  await passar(a);
  assert.deepEqual(enviadas(), [
    "confirm",
    "readyForPickup",
    "dispatch",
    "delivered",
  ]);
  const fim = await pedidoDe(a, orderId);
  assert.equal(fim.estado, "CONCLUIDO");
  assert.equal(fim.statusEnviado, "ENTREGUE");
  assert.ok(fim.acoes.every((x) => x.estado === "ENVIADA"));

  // Retirada nunca manda "saiu"; sem sendDelivered, não manda "entregue".
  aplicativo.recebidas = [];
  const retirada = novoPedido(a, {
    type: "TAKEOUT",
    delivery: null,
    sendDelivered: false,
  });
  await avisar(a, retirada);
  await passar(a);
  const vendaRetirada = (await pedidoDe(a, retirada)).vendaId!;
  situacao(vendaRetirada, "SAIU_ENTREGA");
  await passar(a);
  situacao(vendaRetirada, "ENTREGUE");
  await passar(a);
  assert.deepEqual(enviadas(), ["confirm", "readyForPickup"]);
  assert.equal((await pedidoDe(a, retirada)).estado, "CONCLUIDO");

  // Cancelada no PDV: o aplicativo recebe o pedido de cancelamento.
  aplicativo.recebidas = [];
  const cancelada = novoPedido(a);
  await avisar(a, cancelada);
  await passar(a);
  situacao(
    (await pedidoDe(a, cancelada)).vendaId!,
    "CANCELADO",
    "Faltou massa",
  );
  await passar(a);
  assert.deepEqual(enviadas(), ["confirm", "requestCancellation"]);
  assert.deepEqual(aplicativo.recebidas[1].corpo, {
    reason: "Faltou massa",
    code: "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
    mode: "MANUAL",
  });
});

test("caixa de saída: ordem por pedido, 422 conta como feito, erro de contrato para", async () => {
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  // O aplicativo recusa a confirmação: nada depois dela sai.
  aplicativo.status.set("confirm", 400);
  await passar(a);
  const vendaId = (await pedidoDe(a, orderId)).vendaId!;
  situacao(vendaId, "SAIU_ENTREGA");
  await passar(a);
  assert.deepEqual(enviadas(), []);
  let pedido = await pedidoDe(a, orderId);
  assert.deepEqual(
    pedido.acoes.map((x) => [x.tipo, x.estado, x.tentativas, x.ultimoErro]),
    [
      ["CONFIRM", "PENDENTE", 1, "contrato"],
      ["DISPATCH", "PENDENTE", 0, null],
    ],
  );
  // Cinco recusas: vira FALHOU e aparece para a equipe.
  for (let i = 0; i < 4; i++) {
    await db.openDeliveryAcao.updateMany({
      where: { pedidoId: pedido.id, tipo: "CONFIRM" },
      data: { proximaTentativaEm: new Date(0) },
    });
    await passar(a);
  }
  pedido = await pedidoDe(a, orderId);
  assert.deepEqual(
    pedido.acoes.map((x) => [x.tipo, x.estado]),
    [
      ["CONFIRM", "FALHOU"],
      ["DISPATCH", "PENDENTE"],
    ],
  );
  const painel = await listarPedidosOdDaEquipe(a.escopo);
  assert.deepEqual(painel[0].acoesComFalha, [
    { tipo: "CONFIRM", erro: "contrato" },
  ]);
  assert.equal((await listarConexoesOd(a.ctx))[0].acoesComFalha, 1);
  // Tentar de novo reabre; agora o aplicativo diz 422 (já estava confirmado).
  aplicativo.status.set("confirm", 422);
  await tentarDeNovoOd(a.escopo, pedido.id);
  await passar(a);
  pedido = await pedidoDe(a, orderId);
  assert.deepEqual(
    pedido.acoes.map((x) => [x.tipo, x.estado]),
    [
      ["CONFIRM", "ENVIADA"],
      ["DISPATCH", "ENVIADA"],
    ],
  );
  assert.deepEqual(enviadas(), ["dispatch"]);
});

test("cancelamento pelo aplicativo: antes da venda, pedido de cancelamento e cancelado", async () => {
  // 1. Pedido esperando a equipe: o cancelamento é aceito sozinho.
  pdv.resposta = { ok: false, motivo: "O caixa está fechado." };
  const semVenda = novoPedido(a);
  await avisar(a, semVenda);
  await passar(a);
  await avisar(a, semVenda, "ORDER_CANCELLATION_REQUEST");
  await passar(a);
  let pedido = await pedidoDe(a, semVenda);
  assert.equal(pedido.estado, "CANCELADO_APP");
  assert.equal(pedido.cancelamentoPedido, false);
  assert.deepEqual(enviadas(), ["acceptCancellation"]);
  assert.equal(await contarPedidosOdDaEquipe(a.escopo), 0);

  // 2. Pedido com venda: a equipe decide. Negar mantém o pedido.
  pdv.resposta = null;
  aplicativo.recebidas = [];
  const comVenda = novoPedido(a);
  await avisar(a, comVenda);
  await passar(a);
  await avisar(a, comVenda, "ORDER_CANCELLATION_REQUEST");
  await passar(a);
  pedido = await pedidoDe(a, comVenda);
  assert.equal(pedido.estado, "ACEITO");
  assert.equal(pedido.cancelamentoPedido, true);
  assert.equal((await listarPedidosOdDaEquipe(a.escopo))[0].id, pedido.id);
  await responderCancelamentoOd(a.escopo, pedido.id, false, "Já está no forno");
  await passar(a);
  pedido = await pedidoDe(a, comVenda);
  assert.equal(pedido.estado, "ACEITO");
  assert.equal(pedido.cancelamentoPedido, false);
  assert.deepEqual(aplicativo.recebidas.at(-1), {
    caminho: `${comVenda}/denyCancellation`,
    corpo: { reason: "Já está no forno", code: "DISH_ALREADY_DONE" },
  });
  await assert.rejects(
    responderCancelamentoOd(a.escopo, pedido.id, true),
    /não está mais/,
  );
  // Pede de novo; agora a equipe aceita (a venda é cancelada por quem chama).
  await avisar(a, comVenda, "ORDER_CANCELLATION_REQUEST");
  await passar(a);
  await responderCancelamentoOd(a.escopo, pedido.id, true);
  situacao(pedido.vendaId!, "CANCELADO", "A pedido do aplicativo");
  await passar(a);
  pedido = await pedidoDe(a, comVenda);
  assert.equal(pedido.estado, "CANCELADO_APP");
  assert.deepEqual(enviadas(), [
    "confirm",
    "denyCancellation",
    "acceptCancellation",
  ]);

  // 3. CANCELLED direto: o pedido fica cancelado e a venda continua ligada.
  aplicativo.recebidas = [];
  const direto = novoPedido(a);
  await avisar(a, direto);
  await passar(a);
  await avisar(a, direto, "CANCELLED");
  await passar(a);
  pedido = await pedidoDe(a, direto);
  assert.equal(pedido.estado, "CANCELADO_APP");
  assert.ok(pedido.vendaId);
  assert.ok(
    (await listarPedidosOdDaEquipe(a.escopo)).some((p) => p.id === pedido.id),
  );
  // Mesmo com a venda cancelada depois, o Tetteo não pede cancelamento ao aplicativo.
  situacao(pedido.vendaId!, "CANCELADO");
  await passar(a);
  assert.deepEqual(enviadas(), ["confirm"]);

  // 4. CANCELLED de pedido que nunca chegou: entra já cancelado, sem venda.
  const aceitosAntes = pdv.aceitos.length;
  const desconhecido = novoPedido(a);
  await avisar(a, desconhecido, "CANCELLED");
  await passar(a);
  await passar(a);
  pedido = await pedidoDe(a, desconhecido);
  assert.equal(pedido.estado, "CANCELADO_APP");
  assert.equal(pedido.vendaId, null);
  assert.equal(pdv.aceitos.length, aceitosAntes);
  // Evento de tipo que o Tetteo não usa é ignorado, não fica pendente.
  await avisar(a, desconhecido, "PICKED_UP");
  await passar(a);
  assert.equal(
    await db.openDeliveryEvento.count({ where: { estado: "IGNORADO" } }),
    1,
  );
  assert.equal(
    await db.openDeliveryEvento.count({ where: { estado: "PENDENTE" } }),
    0,
  );
});

test("uma unidade não vê nem mexe nos pedidos da outra", async () => {
  pdv.resposta = { ok: false, motivo: "O caixa está fechado." };
  const orderId = novoPedido(a);
  await avisar(a, orderId);
  await passar(a);
  const pedido = await pedidoDe(a, orderId);
  assert.equal((await listarPedidosOdDaEquipe(b.escopo)).length, 0);
  assert.equal(await contarPedidosOdDaEquipe(b.escopo), 0);
  await assert.rejects(tentarDeNovoOd(b.escopo, pedido.id), /não está mais/);
  await assert.rejects(
    recusarOd(b.escopo, pedido.id, "x", "SYSTEMIC_ISSUES"),
    /não está mais/,
  );
  await assert.rejects(
    responderCancelamentoOd(b.escopo, pedido.id, true),
    /não está mais/,
  );
  assert.equal((await pedidoDe(a, orderId)).estado, "AGUARDANDO_EQUIPE");
  assert.deepEqual(
    (await listarConexoesOd(b.ctx)).map((c) => c.nome),
    ["Aplicativo B"],
  );

  // Pedido de outra loja avisado na conexão da B: não entra.
  pdv.resposta = null;
  await avisar(b, orderId);
  await passar(b);
  assert.equal(await db.openDeliveryPedido.count({ where: b.escopo }), 0);
  const evento = await db.openDeliveryEvento.findFirstOrThrow({
    where: b.escopo,
  });
  assert.deepEqual(
    [evento.estado, evento.ultimoErro],
    ["FALHOU", "identidade"],
  );
  assert.equal(pdv.aceitos.length, 0);
  assert.equal(await pedidoOdDaVenda(b.escopo, "venda-inexistente"), null);

  // Remover: com histórico a conexão fica desativada e sem segredo; sem, some.
  assert.deepEqual(await removerConexaoOd(a.ctx, a.conexaoId), {
    apagada: false,
  });
  const removida = await db.openDeliveryConexao.findUniqueOrThrow({
    where: { id: a.conexaoId },
  });
  assert.deepEqual(
    [
      removida.ativa,
      removida.clientSecretCifrado,
      removida.apiKeyHash,
      removida.tokenCifrado,
    ],
    [false, "", "", null],
  );
  assert.equal((await listarConexoesOd(a.ctx)).length, 0);
  assert.equal(
    (await receberEventoOd(aviso(a, orderId), a.conexaoId)).status,
    401,
  );
  const nova = await criarConexaoOd(a.ctx, {
    nome: "Aplicativo A",
    baseUrl: BASE,
    clientId: "x",
    clientSecret: "y",
  });
  assert.deepEqual(await removerConexaoOd(a.ctx, nova.id), { apagada: true });
});

test("conexão por consulta grava e confirma os eventos; credencial recusada pausa", async () => {
  await db.openDeliveryConexao.update({
    where: { id: a.conexaoId },
    data: { usarPolling: true },
  });
  const orderId = novoPedido(a);
  const eventId = randomUUID();
  aplicativo.fila = [
    {
      eventId,
      eventType: "CREATED",
      orderId,
      orderURL: "https://ignorado.example/x",
      createdAt: new Date().toISOString(),
    },
  ];
  await passar(a);
  assert.deepEqual(aplicativo.confirmados, [
    { id: eventId, orderId, eventType: "CREATED" },
  ]);
  const evento = await db.openDeliveryEvento.findFirstOrThrow({
    where: a.escopo,
  });
  assert.equal(evento.origem, "POLLING");
  assert.ok(evento.confirmadoEm);
  assert.equal((await pedidoDe(a, orderId)).estado, "ACEITO");
  // Antes de 30 s não consulta de novo.
  aplicativo.fila = [{ eventId: randomUUID(), eventType: "CREATED", orderId }];
  await passar(a);
  assert.equal(aplicativo.confirmados.length, 1);

  // 401 duas vezes: a conexão pausa, esquece o token e guarda só o código.
  const recusar = (async (input: RequestInfo | URL) =>
    String(input).endsWith("/oauth/token")
      ? Response.json({ access_token: "token-ficticio-9", expires_in: 3600 })
      : new Response("segredo no corpo", { status: 401 })) as typeof fetch;
  await avisar(a, novoPedido(a));
  await processarConexaoOd(a.conexaoId, portas, recusar);
  const pausada = await db.openDeliveryConexao.findUniqueOrThrow({
    where: { id: a.conexaoId },
  });
  assert.equal(pausada.ultimoErro, "reautenticar");
  assert.equal(pausada.tokenCifrado, null);
  assert.equal(pausada.concessaoDono, null);
  assert.ok(pausada.concessaoAte && pausada.concessaoAte > new Date());
  // Pausada, a passagem seguinte nem começa.
  const antes = aplicativo.tokens;
  await passar(a);
  assert.equal(aplicativo.tokens, antes);
  assert.equal(
    await db.openDeliveryEvento.count({ where: { estado: "PENDENTE" } }),
    1,
  );
});
