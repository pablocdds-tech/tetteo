import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { db } from "@/server/db";
import { encryptChannelValue } from "@/server/atendimento-credenciais";
import { channelFor } from "./providers";

const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(target.hostname) ||
  !target.pathname.includes("_test")
)
  throw new Error("Exige PostgreSQL local exclusivo _test.");
after(async () => db.$disconnect());
const recipient = "+12025550123";

/** A última porta antes da rede: confere a conta de novo, na hora do envio. */
test("liberação da equipe deixa sair só o que uma pessoa escreveu, sem consultar modelo", async (t) => {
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
