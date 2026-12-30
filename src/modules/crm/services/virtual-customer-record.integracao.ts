import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { publicarPedidoRecebido } from "@/server/pedidos-recebidos";
import { criarEnderecoAtendimento } from "./atendimento";
import { crmUser } from "./scope";
import {
  createVirtualCustomer,
  getVirtualCustomerRecord,
} from "./virtual-customer-record";

const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(target.hostname) ||
  !target.pathname.includes("_test")
)
  throw new Error("Exige PostgreSQL local exclusivo _test.");
after(async () => db.$disconnect());

// O WhatsApp entrega sem o nono dígito; o cadastro guarda com ele.
const sender = "+558490000001";
const saved = "5584990000001";
const address = {
  logradouro: "Rua Fictícia",
  numero: "10",
  complemento: "",
  bairro: "Bairro de Ensaio",
  cidade: "Natal",
  uf: "RN",
  cep: "",
  referencia: "",
};

async function fixture() {
  const organization = await db.organizacao.create({
    data: { nome: "Rede fictícia cadastro", slug: randomUUID() },
  });
  const unit = await db.unidade.create({
    data: {
      organizacaoId: organization.id,
      nome: "Unidade fictícia",
      codigo: "TESTE",
    },
  });
  const actor = await db.usuario.create({
    data: {
      nome: "Atendente fictícia",
      email: `${randomUUID()}@example.invalid`,
      status: "ATIVO",
    },
  });
  const context = (...permissions: string[]): ContextoSessao => ({
    usuario: {
      id: actor.id,
      nome: actor.nome,
      email: actor.email,
      avatarUrl: null,
    },
    organizacao: { id: organization.id, nome: organization.nome },
    unidadeAtiva: { id: unit.id, nome: unit.nome, codigo: unit.codigo },
    unidadesVisiveis: [{ id: unit.id, nome: unit.nome, codigo: unit.codigo }],
    podeVerRedeInteira: false,
    permissoes: new Set(permissions),
    ehDiretor: false,
  });
  const scope = { organizacaoId: organization.id, unidadeId: unit.id };
  async function conversation(
    externalCustomerId = sender,
    mode = "EVOLUTION",
    extra: { contactId?: string; displayName?: string } = {},
  ) {
    const account = await db.avChannelAccount.create({
      data: {
        organizationId: organization.id,
        storeId: unit.id,
        name: "Canal fictício",
        mode,
        active: false,
      },
    });
    return db.avConversation.create({
      data: {
        organizationId: organization.id,
        storeId: unit.id,
        accountId: account.id,
        externalCustomerId,
        displayName: "Bia do WhatsApp",
        nameSource: "WHATSAPP_PROFILE",
        agentEnabled: false,
        ...extra,
      },
    });
  }
  const contact = (name: string, phone: string | null, storeId = unit.id) =>
    db.crmContact.create({ data: { storeId, name, phone } });
  async function sale(
    numero: number,
    status: string,
    extra: {
      clienteId?: string;
      entrega?: { telefone: string };
      criadaEm?: Date;
    },
  ) {
    const aberto = await db.pdvCaixa.findFirst({ where: scope });
    const caixa =
      aberto ??
      (await db.pdvCaixa.create({
        data: {
          ...scope,
          localEstoqueId: "local-ficticio",
          abertoPorId: actor.id,
          operador: actor.nome,
          saldoInicialCentavos: 0,
        },
      }));
    return db.pdvVenda.create({
      data: {
        ...scope,
        caixaId: caixa.id,
        chave: randomUUID(),
        payloadHash: "ensaio",
        usuarioId: actor.id,
        operador: actor.nome,
        modalidade: "ENTREGA",
        subtotalCentavos: 5000,
        descontoCentavos: 0,
        taxaCentavos: 0,
        totalCentavos: 5000,
        trocoCentavos: 0,
        itens: [{ nome: "Pizza de ensaio", quantidade: 1 }],
        pagamentos: [],
        consumo: [],
        ...extra,
        pedido: {
          create: {
            numero,
            status,
            ...(status === "ENTREGUE" ? { entregueEm: new Date() } : {}),
          },
        },
      },
    });
  }
  const received = (
    telefone: string,
    extra: Record<string, unknown> = {},
    escopo = scope,
  ) =>
    db.$transaction((tx) =>
      publicarPedidoRecebido(tx, escopo, "CARDAPIO_WEB", randomUUID(), {
        numeroOrigem: "501",
        canal: "Cardápio Web",
        situacao: "confirmed",
        situacaoNome: "Confirmado",
        etapa: "COZINHA",
        modalidade: "ENTREGA",
        criadoEm: new Date().toISOString(),
        atualizadoEm: new Date().toISOString(),
        agendadoPara: null,
        cliente: "Beatriz Fictícia",
        observacao: "",
        totalCentavos: 7200,
        freteCentavos: 500,
        itens: [
          {
            produtoId: "1",
            nome: "Calzone de ensaio",
            quantidade: 2,
            observacao: "",
            precoUnitarioCentavos: 3350,
            totalCentavos: 6700,
            complementos: [],
          },
        ],
        pagamentos: [],
        entrega: { destinatario: "Beatriz Fictícia", telefone, ...address },
        ...extra,
      }),
    );
  return {
    unit,
    organization,
    scope,
    context,
    conversation,
    contact,
    sale,
    received,
  };
}
const team = ["crm.ver", "crm.editar", "pdv.ver"];

test("telefone sem o nono dígito encontra o cadastro, sem vincular a conversa nem avisar a IA", async () => {
  const f = await fixture();
  const other = await fixture();
  await other.contact("Pessoa de outra rede", saved);
  const talk = await f.conversation();
  const empty = await getVirtualCustomerRecord(
    f.context(...team),
    f.unit.id,
    talk.id,
  );
  assert.equal(empty.situation, "NONE");
  assert.equal(empty.customer, null);
  assert.equal(empty.phone, saved);
  assert.equal(empty.suggestion.name, "Bia do WhatsApp");

  const contact = await f.contact("Beatriz Fictícia", saved);
  await criarEnderecoAtendimento(crmUser(f.context(...team)), contact.id, {
    storeId: f.unit.id,
    chaveUUID: randomUUID(),
    rotulo: "Casa",
    principal: true,
    endereco: address,
  });
  const found = await getVirtualCustomerRecord(
    f.context(...team),
    f.unit.id,
    talk.id,
  );
  assert.equal(found.situation, "PHONE");
  assert.deepEqual(found.customer, {
    id: contact.id,
    nome: "Beatriz Fictícia",
    telefone: saved,
  });
  assert.equal(found.addresses[0].endereco.logradouro, "Rua Fictícia");
  const after = await db.avConversation.findUniqueOrThrow({
    where: { id: talk.id },
  });
  assert.equal(after.contactId, null);
  assert.equal(after.version, talk.version);
  assert.equal(
    await db.crmIdentity.count({ where: { contactId: contact.id } }),
    0,
  );
});

test("dois cadastros no mesmo número pedem escolha; id de fora da lista não abre cadastro", async () => {
  const f = await fixture();
  const old = await f.contact("Cadastro antigo", sender.slice(1));
  const current = await f.contact("Cadastro novo", saved);
  const stranger = await f.contact("Outra pessoa", "5584990000002");
  const talk = await f.conversation();
  const read = (id?: string) =>
    getVirtualCustomerRecord(f.context(...team), f.unit.id, talk.id, id);
  const doubt = await read();
  assert.equal(doubt.situation, "AMBIGUOUS");
  assert.equal(doubt.customer, null);
  assert.deepEqual(
    doubt.candidates.map((c) => c.id),
    [old.id, current.id],
  );
  assert.equal((await read(current.id)).customer?.id, current.id);
  assert.equal((await read(stranger.id)).customer, null);
});

test("vínculo confirmado prevalece sobre o telefone", async () => {
  const f = await fixture();
  const linked = await f.contact("Titular confirmado", null);
  await f.contact("Dono do telefone", saved);
  const talk = await f.conversation(sender, "EVOLUTION", {
    contactId: linked.id,
  });
  const record = await getVirtualCustomerRecord(
    f.context(...team),
    f.unit.id,
    talk.id,
  );
  assert.equal(record.situation, "LINKED");
  assert.equal(record.customer?.id, linked.id);
});

test("cadastra pela conversa com o telefone do canal; repetir ou duplicar não cria outro", async () => {
  const f = await fixture();
  const talk = await f.conversation();
  const body = {
    storeId: f.unit.id,
    requestId: randomUUID(),
    name: "Beatriz Fictícia",
  };
  await assert.rejects(
    createVirtualCustomer(f.context("crm.ver"), talk.id, body),
    /Sem acesso/,
  );
  await assert.rejects(
    createVirtualCustomer(f.context(...team), talk.id, {
      ...body,
      phone: "5584999999999",
    }),
  );
  const first = await createVirtualCustomer(f.context(...team), talk.id, body);
  assert.equal(first.cliente.telefone, saved);
  const replay = await createVirtualCustomer(f.context(...team), talk.id, body);
  assert.equal(replay.cliente.id, first.cliente.id);
  await assert.rejects(
    createVirtualCustomer(f.context(...team), talk.id, {
      ...body,
      requestId: randomUUID(),
    }),
    /Já existe um cadastro/,
  );
  const stored = await db.crmContact.findMany({
    where: { storeId: f.unit.id },
  });
  assert.equal(stored.length, 1);
  assert.equal(stored[0].marketingOptIn, false);
});

test("cadastro antigo sem o nono dígito também impede o segundo", async () => {
  const f = await fixture();
  await f.contact("Cadastro antigo", sender.slice(1));
  const talk = await f.conversation();
  await assert.rejects(
    createVirtualCustomer(f.context(...team), talk.id, {
      storeId: f.unit.id,
      requestId: randomUUID(),
      name: "Beatriz Fictícia",
    }),
    /Já existe um cadastro/,
  );
});

test("número estrangeiro e demonstração explicam o limite e não criam cadastro", async () => {
  const f = await fixture();
  for (const [key, mode, kind] of [
    ["+12025550123", "META", "FOREIGN"],
    ["demo:visitante", "DEMO", "DEMO"],
  ] as const) {
    const talk = await f.conversation(key, mode);
    const record = await getVirtualCustomerRecord(
      f.context(...team),
      f.unit.id,
      talk.id,
    );
    assert.equal(record.phoneKind, kind);
    assert.equal(record.phone, kind === "DEMO" ? null : key);
    await assert.rejects(
      createVirtualCustomer(f.context(...team), talk.id, {
        storeId: f.unit.id,
        requestId: randomUUID(),
        name: "Visitante",
      }),
      /telefone brasileiro/,
    );
  }
});

test("reúne PDV, Cardápio Web e Saipos do cliente, com situação atual e só desta unidade", async () => {
  const f = await fixture();
  const other = await fixture();
  const contact = await f.contact("Beatriz Fictícia", saved);
  const someone = await f.contact("Outra pessoa", "5584990000002");
  const talk = await f.conversation();
  await f.sale(11, "SAIU_ENTREGA", { clienteId: contact.id });
  await f.sale(12, "ENTREGUE", { entrega: { telefone: "84990000001" } });
  // Venda de outro cadastro entregue neste telefone continua sendo dele.
  await f.sale(13, "ENTREGUE", {
    clienteId: someone.id,
    entrega: { telefone: "84990000001" },
  });
  await f.sale(14, "ENTREGUE", {
    clienteId: contact.id,
    criadaEm: new Date(Date.now() - 200 * 86_400_000),
  });
  await f.received("(84) 99000-0001");
  await f.received("(84) 99000-0002", { numeroOrigem: "502" });
  await other.received("(84) 99000-0001", { numeroOrigem: "999" }, other.scope);
  await db.crmSale.createMany({
    data: [
      { externalId: "saipos-1", status: "COMPLETED" as const },
      { externalId: "saipos-2", status: "CANCELLED" as const },
    ].map((sale) => ({
      ...sale,
      storeId: f.unit.id,
      crmContactId: contact.id,
      source: "SAIPOS" as const,
      totalAmount: "81.90",
      soldAt: new Date(Date.now() - 86_400_000),
      itemsJson: [
        { desc_sale_item: "Pizza antiga", quantity: 1, deleted: "N" },
        { desc_sale_item: "Item retirado", quantity: 1, deleted: "Y" },
      ],
    })),
  });
  const record = await getVirtualCustomerRecord(
    f.context(...team),
    f.unit.id,
    talk.id,
  );
  assert.deepEqual(
    record.orders.map((o) => `${o.origin} ${o.number} ${o.status}`).sort(),
    [
      "Cardápio Web 501 COZINHA",
      "Saipos saipos-1 CONCLUIDA",
      "Saipos saipos-2 CANCELADO",
      "Tetteo 11 SAIU_ENTREGA",
      "Tetteo 12 ENTREGUE",
    ],
  );
  const imported = record.orders.find((o) => o.number === "saipos-1")!;
  assert.equal(imported.totalCents, 8190);
  assert.deepEqual(imported.items, [{ name: "Pizza antiga", quantity: 1 }]);
  assert.equal(record.purchases?.count, 1);
  // Sem endereço salvo, a última entrega vira sugestão; não vira cadastro.
  assert.equal(record.suggestion.address?.bairro, "Bairro de Ensaio");
  assert.equal(record.addresses.length, 0);
});

test("sem permissão de PDV os pedidos ficam de fora e a resposta diz isso", async () => {
  const f = await fixture();
  await f.received("(84) 99000-0001");
  const talk = await f.conversation();
  const record = await getVirtualCustomerRecord(
    f.context("crm.ver"),
    f.unit.id,
    talk.id,
  );
  assert.equal(record.ordersAccess, false);
  assert.deepEqual(record.orders, []);
  assert.equal(record.suggestion.address, null);
});

test("conversa de outra unidade não é consultada nem recebe cadastro", async () => {
  const f = await fixture();
  const other = await fixture();
  const talk = await other.conversation();
  await assert.rejects(
    getVirtualCustomerRecord(f.context(...team), f.unit.id, talk.id),
    /Conversa indisponível/,
  );
  await assert.rejects(
    getVirtualCustomerRecord(f.context(...team), other.unit.id, talk.id),
    /Sem acesso/,
  );
  await assert.rejects(
    createVirtualCustomer(f.context(...team), talk.id, {
      storeId: f.unit.id,
      requestId: randomUUID(),
      name: "Tentativa",
    }),
    /Conversa indisponível/,
  );
});
