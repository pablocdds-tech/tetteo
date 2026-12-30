import assert from "node:assert/strict";
import test from "node:test";
import { conversationDate, takeoverLabel } from "./virtual-inbox-labels";

// 30/12/2026, 01:30 em São Paulo: em UTC já são 04:30 do mesmo dia.
const now = new Date("2026-12-30T04:30:00.000Z");

test("a lista mostra a hora só para mensagem de hoje", () => {
  assert.equal(conversationDate("2026-12-30T04:05:00.000Z", now), "01:05");
});

test("mensagem de ontem não parece de hoje, mesmo com poucas horas", () => {
  // 23:50 do dia 29 em São Paulo, embora em UTC já seja dia 30.
  assert.equal(conversationDate("2026-12-30T02:50:00.000Z", now), "Ontem");
});

test("mensagem mais antiga mostra o dia, e o ano quando não é o atual", () => {
  assert.equal(conversationDate("2026-11-21T16:00:44.000Z", now), "21/11");
  assert.equal(conversationDate("2025-08-02T12:00:00.000Z", now), "02/08/2025");
});

const human = {
  accountActive: false,
  agentEnabled: false,
  mine: false,
  status: "OPEN",
} as const;

test("com a IA desligada, qualquer conversa sem dono pode ir para o meu nome", () => {
  // Conversa importada nasce com a IA desligada nela mesma.
  assert.equal(takeoverLabel(human), "Colocar no meu nome");
  assert.equal(
    takeoverLabel({ ...human, agentEnabled: true }),
    "Colocar no meu nome",
  );
});

test("a conversa que já é minha ou está resolvida não oferece o botão", () => {
  assert.equal(takeoverLabel({ ...human, mine: true }), null);
  assert.equal(takeoverLabel({ ...human, status: "RESOLVED" }), null);
});

test("com a IA respondendo, o botão continua sendo assumir o atendimento", () => {
  assert.equal(
    takeoverLabel({ ...human, accountActive: true, agentEnabled: true }),
    "Assumir atendimento",
  );
});
