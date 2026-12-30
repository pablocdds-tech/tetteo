import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { db } from "@/server/db";
import { encryptChannelValue } from "@/server/atendimento-credenciais";
import { deliverVirtualOutbox } from "@/modules/crm/services/virtual-runtime";
import { channelFor } from "./providers";

const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(target.hostname) ||
  !target.pathname.includes("_test")
)
  throw new Error("Exige PostgreSQL local exclusivo _test.");
after(async () => db.$disconnect());
const recipient = "+12025550123";

async function realAccount() {
  const url = process.env.EVOLUTION_URL ?? "http://evolution_api:8080";
  const organization = await db.organizacao.create({
    data: { nome: "Envio fictício", slug: randomUUID() },
  });
  const unit = await db.unidade.create({
    data: {
      organizacaoId: organization.id,
      nome: "Unidade fictícia",
      codigo: "TESTE",
    },
  });
  const accountId = randomUUID(),
    instance = `fixture-${randomUUID()}`,
    scope = { organizationId: organization.id, storeId: unit.id, accountId };
  await db.avChannelAccount.create({
    data: {
      id: accountId,
      organizationId: organization.id,
      storeId: unit.id,
      name: "Canal fictício",
      mode: "EVOLUTION",
      active: false,
      connection: {
        create: {
          bindingKey: `evolution:${url}:${instance}`,
          settings: { url, instance },
          encryptedCredentials: encryptChannelValue(
            scope,
            JSON.stringify({
              apiKey: "fixture-private-key",
              webhookSecret: "fixture-webhook-secret-with-thirty-two-chars",
            }),
          ),
          connectionState: "VERIFIED",
          verifiedRevision: 1,
          verifiedAt: new Date(),
        },
      },
    },
  });
  const conversation = await db.avConversation.create({
    data: {
      ...scope,
      externalCustomerId: recipient,
      displayName: "Cliente fictício",
    },
  });
  return { accountId, scope, conversation };
}

test("envio interrompido é conferido pelo texto, sem código para o cliente e sem reenviar", async (t) => {
  const { accountId, scope, conversation } = await realAccount();
  await db.avChannelAccount.update({
    where: { id: accountId },
    data: { teamRepliesEnabled: true },
  });
  // O mesmo "ok" já tinha saído antes pelo painel e pelo celular.
  const reply = (extra: Record<string, unknown> = {}) =>
    db.avMessageOutbox.create({
      data: {
        ...scope,
        conversationId: conversation.id,
        requestId: randomUUID(),
        version: conversation.version,
        author: "HUMAN",
        text: "ok",
        ...extra,
      },
    });
  await reply({ state: "ACCEPTED", providerId: "do-painel" });
  await db.avMessage.create({
    data: {
      ...scope,
      conversationId: conversation.id,
      externalId: "do-celular",
      direction: "OUTBOUND",
      author: "HUMAN",
      text: "ok",
    },
  });
  const pending = await reply();
  const stored = (id: string) => ({
    key: {
      id,
      fromMe: true,
      remoteJid: `${recipient.slice(1)}@s.whatsapp.net`,
    },
    message: { conversation: "ok" },
    messageTimestamp: Math.floor(Date.now() / 1000),
  });
  let records = [stored("do-painel"), stored("do-celular")];
  const sent: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/message/sendText/")) {
        sent.push(JSON.parse(String(init?.body)).text);
        throw new Error("conexão caiu depois do envio");
      }
      return Response.json({ messages: { records } });
    },
  );
  const state = async () =>
    db.avMessageOutbox.findUniqueOrThrow({ where: { id: pending.id } });
  await deliverVirtualOutbox(20, channelFor);
  assert.deepEqual(sent, ["ok"]);
  assert.equal((await state()).state, "UNCERTAIN");
  // As duas que existem têm dono: não provam nada, e nada é reenviado.
  await deliverVirtualOutbox(20, channelFor);
  assert.equal((await state()).state, "UNCERTAIN");
  records = [...records, stored("a-nossa")];
  await deliverVirtualOutbox(20, channelFor);
  assert.equal((await state()).state, "ACCEPTED");
  assert.equal((await state()).providerId, "a-nossa");
  assert.deepEqual(sent, ["ok"]);
});

/** A última porta antes da rede: confere a conta de novo, na hora do envio. */
test("liberação da equipe deixa sair só o que uma pessoa escreveu, sem consultar modelo", async (t) => {
  const { accountId, scope, conversation } = await realAccount();
  const out = (author: "HUMAN" | "AGENT") =>
    db.avMessageOutbox.create({
      data: {
        ...scope,
        conversationId: conversation.id,
        requestId: randomUUID(),
        version: 1,
        author,
        text: "Mensagem fictícia",
        // Fora da fila: aqui só interessa a decisão desta porta.
        state: "DISCARDED",
      },
    });
  let sends = 0;
  t.mock.method(globalThis, "fetch", async () => {
    sends++;
    return Response.json({ key: { id: `fixture-${randomUUID()}` } });
  });
  const send = async (author: "HUMAN" | "AGENT") =>
    (await channelFor(accountId)).sendText({
      recipient,
      text: "Mensagem fictícia",
      correlationId: (await out(author)).id,
    });
  assert.deepEqual(await send("HUMAN"), {
    state: "FAILED",
    error: "CHANNEL_NOT_ACTIVE",
  });
  await db.avChannelAccount.update({
    where: { id: accountId },
    data: { teamRepliesEnabled: true },
  });
  assert.equal((await send("HUMAN")).state, "ACCEPTED");
  assert.equal(sends, 1);
  assert.deepEqual(await send("AGENT"), {
    state: "FAILED",
    error: "CHANNEL_NOT_ACTIVE",
  });
  assert.equal(sends, 1);
});
