import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { db } from "@/server/db";
import { lerConfiguracaoCw, salvarConfiguracaoCw } from "./configuracao";
import { resolverDivergenciaCw } from "./divergencias";
import { alterarImportacaoCw, iniciarImportacaoCw } from "./historico";
import { reprocessarCw } from "./painel";
import {
  confirmarLegadoCw,
  gravarEventoCw,
  painelRecebimentoCw,
  prepararLegadoCw,
} from "./recebimento";
import { cifrarCw, type EscopoCw } from "./seguranca";
import { processarRecebimentoCw } from "./worker";

/** Fornecedor simulado: nenhum pedido real, nenhuma rede. */
type Remoto = {
  status: string;
  sales_channel: string;
  external_order_id: string | null;
  updated_at: string;
};
const fetchOriginal = globalThis.fetch;
const segredo = "webhook-ficticio-saida-".repeat(2);
// Recente de propósito: a recuperação de cartões só olha as últimas 24 horas.
const criadoEm = new Date(Date.now() - 3_600_000).toISOString();
const depois = new Date(Date.now() - 1_800_000).toISOString();
let a: EscopoCw, b: EscopoCw;
let recebimentoId = "";
let remotos = new Map<number, Remoto>();
let historico: number[] = [];
let criacao: "ok" | "cria-e-cai" | "existe" | "invalido" | "limite" = "ok";
let posts = 0;
let proximoId = 7001;

function detalhe(id: number, r: Remoto) {
  return {
    id,
    merchant_id: 101,
    display_id: id,
    order_type: "takeout",
    created_at: criadoEm,
    total: 92,
    items: [],
    payments: [],
    ...r,
  };
}

before(() => {
  const url = new URL(process.env.DATABASE_URL || "");
  if (
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    !url.pathname.includes("_test")
  )
    throw new Error("Use exclusivamente um banco local _test.");
  Object.assign(process.env, {
    CARDAPIOWEB_ENCRYPTION_KEY: "cd".repeat(32),
    APP_URL: "https://tetteo.example.test",
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, "integracao.cardapioweb.com");
    const caminho = url.pathname.replace("/api/partner/v1", "");
    if (caminho === "/merchant")
      return Response.json({ id: 101, name: "Loja fictícia" });
    if (caminho === "/orders/history")
      return Response.json({
        orders: historico.map((id) => ({
          id,
          status: "closed",
          order_type: "takeout",
          sales_channel: "catalog",
          created_at: criadoEm,
          updated_at: criadoEm,
        })),
        pagination: {
          current_page: 1,
          total_pages: 1,
          total_orders: historico.length,
        },
      });
    if (caminho === "/orders" && init?.method === "POST") {
      posts++;
      const corpo = JSON.parse(String(init.body)) as { order_id: string };
      if (criacao === "limite") return new Response("{}", { status: 429 });
      if (criacao === "existe")
        return Response.json(
          { errors: ["Order already exists"] },
          { status: 422 },
        );
      if (criacao === "invalido")
        return Response.json(
          { errors: ["Customer phone must have a valid format"] },
          { status: 422 },
        );
      const id = proximoId++;
      remotos.set(id, {
        status: "waiting_confirmation",
        sales_channel: "integration",
        external_order_id: corpo.order_id,
        updated_at: criadoEm,
      });
      // O pedido foi criado, mas a resposta não chega.
      if (criacao === "cria-e-cai") throw new TypeError("conexão encerrada");
      return Response.json(
        {
          id,
          status: "waiting_confirmation",
          created_at: criadoEm,
          updated_at: criadoEm,
        },
        { status: 201 },
      );
    }
    if (caminho === "/orders")
      return Response.json(
        [...remotos].map(([id, r]) => ({
          id,
          status: r.status,
          order_type: "takeout",
          sales_channel: r.sales_channel,
          created_at: criadoEm,
          updated_at: r.updated_at,
        })),
      );
    const id = Number(caminho.split("/").pop());
    const r =
      remotos.get(id) ??
      (historico.includes(id)
        ? {
            status: "closed",
            sales_channel: "catalog",
            external_order_id: null,
            updated_at: criadoEm,
          }
        : null);
    return r
      ? Response.json(detalhe(id, r))
      : new Response("{}", { status: 404 });
  };
});
after(async () => {
  globalThis.fetch = fetchOriginal;
  await db.$disconnect();
});
beforeEach(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "organizacao", "usuario", "cardapioweb_cota" CASCADE',
  );
  remotos = new Map();
  historico = [];
  criacao = "ok";
  posts = 0;
  proximoId = 7001;
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: "cw-saida-test" },
  });
  const user = await db.usuario.create({
    data: { nome: "Operador", email: "saida@exemplo.test", status: "ATIVO" },
  });
  const [ua, ub] = await Promise.all(
    ["A", "B"].map((codigo) =>
      db.unidade.create({
        data: { organizacaoId: org.id, nome: `Unidade ${codigo}`, codigo },
      }),
    ),
  );
  a = { organizacaoId: org.id, unidadeId: ua.id, usuarioId: user.id };
  b = { organizacaoId: org.id, unidadeId: ub.id, usuarioId: user.id };
  await prepararLegadoCw(a, "producao", "api-ficticia", segredo);
  recebimentoId = (await painelRecebimentoCw(a)).vinculos[0].id;
  await confirmarLegadoCw(a, recebimentoId);
});

async function modo(
  nome: string,
  capacidades: Record<string, boolean> = {},
  administrador = true,
) {
  const atual = await lerConfiguracaoCw(db, a, "producao");
  await salvarConfiguracaoCw(
    a,
    "producao",
    { modo: nome, capacidades, versao: atual.versao },
    administrador,
  );
}
const assistida = () =>
  modo("ASSISTIDA", { enviarPedidos: true, publicarNoPdv: true });

/** Um envio na fila, como `solicitarEnvioCw` deixaria. */
async function enfileirar(numero: string, devido = true) {
  const vinculo = await db.cardapioWebVinculo.create({
    data: {
      ...{ organizacaoId: a.organizacaoId, unidadeId: a.unidadeId },
      recebimentoId,
      referencia: `tetteo-pedido-${numero}`,
      pdvPedidoId: `pedido-${numero}`,
      vendaId: `venda-${numero}`,
      numero,
      modalidade: "RETIRADA",
      totalCentavos: 9200,
    },
  });
  const saida = await db.cardapioWebSaida.create({
    data: {
      organizacaoId: a.organizacaoId,
      unidadeId: a.unidadeId,
      recebimentoId,
      vinculoId: vinculo.id,
      chave: `criar:${vinculo.referencia}`,
      proximaTentativaEm: new Date(Date.now() + (devido ? -1000 : 3_600_000)),
      cargaCifrada: cifrarCw(
        JSON.stringify({ order_id: vinculo.referencia }),
        JSON.stringify([
          "cardapioweb:saida:v1",
          a.organizacaoId,
          a.unidadeId,
          recebimentoId,
        ]),
      ),
    },
  });
  return { vinculoId: vinculo.id, saidaId: saida.id };
}
/** Uma passagem do worker, ignorando pausas e esperas de passagens anteriores. */
async function passar() {
  await db.cardapioWebRecebimento.update({
    where: { id: recebimentoId },
    data: { concessaoAte: null, concessaoDono: null },
  });
  await db.cardapioWebEvento.updateMany({
    where: { recebimentoId, estado: "PENDENTE" },
    data: { proximaTentativaEm: new Date(Date.now() - 1000) },
  });
  await processarRecebimentoCw(recebimentoId);
}
const vencer = (saidaId: string) =>
  db.cardapioWebSaida.update({
    where: { id: saidaId },
    data: { proximaTentativaEm: new Date(Date.now() - 1000) },
  });
const webhook = (id: number, status = "waiting_confirmation") =>
  gravarEventoCw("producao", segredo, {
    event_id: `evento-${id}-${status}`,
    event_type: "ORDER_CREATED",
    merchant_id: 101,
    order_id: id,
    order_status: status,
    created_at: criadoEm,
  });
const cartoes = () => db.pedidoRecebido.count();

test("Observação grava o registro gerencial e não cria cartão; Gestão passa a criar", async () => {
  remotos.set(9001, {
    status: "confirmed",
    sales_channel: "catalog",
    external_order_id: null,
    updated_at: criadoEm,
  });
  assert.equal(await webhook(9001), "recebido");
  await passar();
  const pedido = await db.cardapioWebPedido.findFirstOrThrow({
    where: { orderId: 9001 },
  });
  assert.equal(pedido.pdvPublicadoEm, null);
  assert.equal(
    (pedido.gerencial as { origemComercial: string }).origemComercial,
    "CARDAPIO_WEB",
  );
  assert.equal(await cartoes(), 0);
  await modo("GESTAO", { publicarNoPdv: true });
  await passar();
  await passar();
  assert.equal(await cartoes(), 1);
});

test("pedido enviado é criado uma vez e o retorno por webhook atualiza o vínculo, sem segundo cartão", async () => {
  await assistida();
  const { vinculoId } = await enfileirar("1");
  await passar();
  assert.equal(posts, 1);
  const criado = await db.cardapioWebVinculo.findUniqueOrThrow({
    where: { id: vinculoId },
  });
  assert.equal(criado.estado, "CRIADO");
  assert.equal(criado.orderId, 7001);
  const saida = await db.cardapioWebSaida.findFirstOrThrow({
    where: { vinculoId },
  });
  assert.equal(saida.estado, "CONCLUIDA");
  assert.equal(saida.cargaCifrada, null);
  remotos.get(7001)!.status = "confirmed";
  remotos.get(7001)!.updated_at = depois;
  await webhook(7001, "confirmed");
  await passar();
  await passar();
  assert.equal(posts, 1);
  assert.equal(await cartoes(), 0);
  assert.equal(
    (
      await db.cardapioWebVinculo.findUniqueOrThrow({
        where: { id: vinculoId },
      })
    ).statusRemoto,
    "confirmed",
  );
});

test("webhook que chega antes da resposta do envio espera e não vira uma segunda venda", async () => {
  await assistida();
  const { vinculoId, saidaId } = await enfileirar("2", false);
  // O pedido já existe no fornecedor, mas o Tetteo ainda não tem a resposta.
  remotos.set(7001, {
    status: "waiting_confirmation",
    sales_channel: "integration",
    external_order_id: "tetteo-pedido-2",
    updated_at: criadoEm,
  });
  proximoId = 7002;
  await webhook(7001);
  await passar();
  const esperando = await db.cardapioWebEvento.findFirstOrThrow({
    where: { recebimentoId, eventId: "evento-7001-waiting_confirmation" },
  });
  assert.equal(esperando.estado, "PENDENTE");
  assert.equal(esperando.ultimoErro, "eco");
  assert.equal(await cartoes(), 0);
  // A operação fica "sem confirmação": a fila confere antes de criar de novo.
  await db.cardapioWebSaida.update({
    where: { id: saidaId },
    data: {
      estado: "INCERTA",
      proximaTentativaEm: new Date(Date.now() - 1000),
    },
  });
  await passar();
  await passar();
  assert.equal(posts, 0);
  assert.equal(await cartoes(), 0);
  assert.equal(
    (
      await db.cardapioWebVinculo.findUniqueOrThrow({
        where: { id: vinculoId },
      })
    ).orderId,
    7001,
  );
  assert.equal(
    await db.cardapioWebEvento.count({
      where: { recebimentoId, estado: "PENDENTE" },
    }),
    0,
  );
});

test("resposta perdida depois do envio: confere no fornecedor e não cria outro pedido", async () => {
  await assistida();
  const { vinculoId, saidaId } = await enfileirar("3");
  criacao = "cria-e-cai";
  await passar();
  assert.equal(posts, 1);
  assert.equal(
    (await db.cardapioWebSaida.findUniqueOrThrow({ where: { id: saidaId } }))
      .estado,
    "INCERTA",
  );
  criacao = "ok";
  await vencer(saidaId);
  await passar();
  await passar();
  assert.equal(posts, 1);
  assert.equal(
    (
      await db.cardapioWebVinculo.findUniqueOrThrow({
        where: { id: vinculoId },
      })
    ).estado,
    "CRIADO",
  );
  assert.equal(await cartoes(), 0);
  assert.equal(remotos.size, 1);
});

test("processo interrompido no meio do envio é tratado como resultado desconhecido", async () => {
  await assistida();
  const { vinculoId, saidaId } = await enfileirar("4");
  remotos.set(7001, {
    status: "waiting_confirmation",
    sales_channel: "integration",
    external_order_id: "tetteo-pedido-4",
    updated_at: criadoEm,
  });
  await db.$executeRaw`UPDATE "cardapioweb_saida" SET "estado" = 'ENVIANDO', "atualizadoEm" = now() - interval '5 minutes' WHERE "id" = ${saidaId}`;
  await passar();
  assert.equal(posts, 0);
  assert.equal(
    (
      await db.cardapioWebVinculo.findUniqueOrThrow({
        where: { id: vinculoId },
      })
    ).orderId,
    7001,
  );
});

test("pedido que já existe sem ser localizado vai para revisão, nunca para um novo envio", async () => {
  await assistida();
  const { saidaId } = await enfileirar("5");
  criacao = "existe";
  await passar();
  await vencer(saidaId);
  await passar();
  await vencer(saidaId).catch(() => undefined);
  await passar();
  assert.equal(posts, 1);
  assert.equal(
    (await db.cardapioWebSaida.findUniqueOrThrow({ where: { id: saidaId } }))
      .estado,
    "REVISAO",
  );
  assert.equal(
    await db.cardapioWebDivergencia.count({
      where: { recebimentoId, tipo: "ENVIO_INCERTO", estado: "ABERTA" },
    }),
    1,
  );
});

test("erro de validação recusa em definitivo; limite de uso pausa sem gastar tentativa", async () => {
  await assistida();
  const recusado = await enfileirar("6");
  criacao = "invalido";
  await passar();
  const falhou = await db.cardapioWebSaida.findUniqueOrThrow({
    where: { id: recusado.saidaId },
  });
  assert.equal(falhou.estado, "FALHOU");
  assert.equal(falhou.cargaCifrada, null);
  assert.deepEqual(falhou.detalheErro, [
    "Customer phone must have a valid format",
  ]);
  assert.equal(
    await db.cardapioWebDivergencia.count({
      where: { recebimentoId, tipo: "ENVIO_RECUSADO" },
    }),
    1,
  );
  const limitado = await enfileirar("7");
  criacao = "limite";
  await passar();
  const pausado = await db.cardapioWebSaida.findUniqueOrThrow({
    where: { id: limitado.saidaId },
  });
  assert.equal(pausado.estado, "PENDENTE");
  assert.equal(pausado.tentativas, 0);
  const loja = await db.cardapioWebRecebimento.findUniqueOrThrow({
    where: { id: recebimentoId },
  });
  assert.equal(loja.ultimoErro, "limite");
  assert.ok(
    loja.concessaoAte && loja.concessaoAte.getTime() > Date.now() + 120_000,
  );
});

test("importação histórica repetida não duplica, não cria cartão e respeita pausa", async () => {
  await modo("GESTAO", { publicarNoPdv: true });
  historico = [5001, 5002];
  const inicio = new Date("2026-12-01T00:00:00-03:00");
  const fim = new Date("2026-12-20T00:00:00-03:00");
  const id = await iniciarImportacaoCw(a, recebimentoId, inicio, fim);
  await assert.rejects(iniciarImportacaoCw(a, recebimentoId, inicio, fim));
  await alterarImportacaoCw(a, id, "pausar");
  await passar();
  assert.equal(
    await db.cardapioWebPedido.count({ where: { recebimentoId } }),
    0,
  );
  await alterarImportacaoCw(a, id, "retomar");
  await passar();
  await passar();
  const primeira = await db.cardapioWebImportacao.findUniqueOrThrow({
    where: { id },
  });
  assert.equal(primeira.estado, "CONCLUIDA");
  assert.equal(primeira.novos, 2);
  const pedidos = await db.cardapioWebPedido.findMany({
    where: { recebimentoId },
  });
  assert.deepEqual(
    pedidos.map((p) => [p.orderId, p.registro, p.pdvPublicadoEm]).sort(),
    [
      [5001, "HISTORICO", null],
      [5002, "HISTORICO", null],
    ],
  );
  await alterarImportacaoCw(a, id, "repetir");
  await passar();
  await passar();
  const segunda = await db.cardapioWebImportacao.findUniqueOrThrow({
    where: { id },
  });
  assert.equal(segunda.estado, "CONCLUIDA");
  assert.equal(segunda.novos, 0);
  assert.equal(segunda.existentes, 2);
  assert.equal(
    await db.cardapioWebPedido.count({ where: { recebimentoId } }),
    2,
  );
  assert.equal(await cartoes(), 0);
});

test("outra unidade não resolve divergência, não reprocessa e não altera importação", async () => {
  await assistida();
  const { saidaId } = await enfileirar("8");
  criacao = "invalido";
  await passar();
  const divergencia = await db.cardapioWebDivergencia.findFirstOrThrow({
    where: { recebimentoId },
  });
  await assert.rejects(resolverDivergenciaCw(b, divergencia.id, "RESOLVIDA"));
  await assert.rejects(reprocessarCw(b, "saida", saidaId));
  historico = [5001];
  const importacao = await iniciarImportacaoCw(
    a,
    recebimentoId,
    new Date("2026-12-01T00:00:00-03:00"),
    new Date("2026-12-02T00:00:00-03:00"),
  );
  await assert.rejects(alterarImportacaoCw(b, importacao, "cancelar"));
  await resolverDivergenciaCw(a, divergencia.id, "RESOLVIDA");
  assert.equal(
    (
      await db.cardapioWebDivergencia.findUniqueOrThrow({
        where: { id: divergencia.id },
      })
    ).estado,
    "RESOLVIDA",
  );
});

test("mudança de modo exige administrador, confere versão e fica auditada", async () => {
  await assert.rejects(modo("ASSISTIDA", {}, false));
  await modo("GESTAO");
  await assert.rejects(
    salvarConfiguracaoCw(
      a,
      "producao",
      { modo: "OBSERVACAO", capacidades: {}, versao: 0 },
      true,
    ),
  );
  // Quem não é administrador ainda ajusta o que não escreve fora do Tetteo.
  await modo("GESTAO", { publicarNoPdv: true }, false);
  const lida = await lerConfiguracaoCw(db, a, "producao");
  assert.equal(lida.modo, "GESTAO");
  assert.equal(lida.efetivas.publicarNoPdv, true);
  assert.equal(lida.efetivas.enviarPedidos, false);
  assert.equal(
    await db.auditoria.count({
      where: { entidade: "CardapioWebConfiguracao" },
    }),
    2,
  );
});
