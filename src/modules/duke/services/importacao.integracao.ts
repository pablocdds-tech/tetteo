import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  assinarIdToken,
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";

import { importarCredencial } from "./importacao";

let c: Awaited<ReturnType<typeof criarCenario>>;
const deps = { jwks: async () => jwksDeTeste };

const corpo = (email: string, extra: object = {}) => ({
  usuarioEmail: email,
  registro: registroDeTeste(),
  ...extra,
});

async function recusa(dados: unknown, status: number) {
  const r = await importarCredencial(dados, deps);
  assert.equal(r.ok, false);
  assert.equal(r.ok === false && r.status, status);
  assert.equal(await db.dukeConexaoChatgpt.count(), 0);
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("a importação da credencial", () => {
  test("o diretor vira o dono do Duke da organização", async () => {
    const r = await importarCredencial(corpo(c.diretor.email), deps);
    assert.equal(r.ok, true);
    const linha = await db.dukeConexaoChatgpt.findFirstOrThrow();
    assert.equal(linha.usuarioId, c.diretor.id);
    assert.equal(linha.organizacaoId, c.org.id);
    assert.equal(r.ok && r.conexaoId, linha.id);
    assert.equal(r.ok && r.criada, true);
  });

  test("o e-mail é comparado sem diferenciar maiúsculas", async () => {
    const r = await importarCredencial(
      corpo(c.diretor.email.toUpperCase()),
      deps,
    );
    assert.equal(r.ok, true);
  });

  test("formato inválido é recusado antes de qualquer consulta", async () => {
    await recusa({ usuarioEmail: "não é e-mail", registro: {} }, 400);
    await recusa({ ...corpo(c.diretor.email), sobrando: 1 }, 400);
  });

  test("sem o escopo de uso do plano, não importa", async () => {
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ scopes: ["openid", "profile", "email"] }),
      }),
      422,
    );
  });

  test("ID token adulterado, de outro cliente ou de outro sujeito não importa", async () => {
    const adulterado = `${assinarIdToken().slice(0, -6)}AAAAAA`;
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ id_token: adulterado }),
      }),
      422,
    );
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ client_id: "oaiapp_outro_cliente" }),
      }),
      422,
    );
    await recusa(
      corpo(c.diretor.email, {
        registro: registroDeTeste({ subject: "outro-sujeito" }),
      }),
      422,
    );
  });

  test("sem as chaves da OpenAI, a identidade não é conferida: recusa", async () => {
    const r = await importarCredencial(corpo(c.diretor.email), {
      jwks: async () => {
        throw new Error("fora do ar");
      },
    });
    assert.equal(r.ok === false && r.status, 503);
    assert.equal(await db.dukeConexaoChatgpt.count(), 0);
  });

  test("e-mail que não é de ninguém", async () => {
    await recusa(corpo("ninguem@exemplo.test"), 404);
  });

  test("quem não tem duke.usar não vira dono", async () => {
    await recusa(corpo(c.caixa.email), 403);
  });

  test("permissão só numa loja, e não na rede, não basta", async () => {
    const papel = await db.papel.findFirstOrThrow({
      where: { organizacaoId: c.org.id, nome: "Diretor" },
    });
    const gerente = await db.usuario.create({
      data: {
        nome: "Gerente",
        email: `gerente.${Date.now()}@exemplo.test`,
        status: "ATIVO",
      },
    });
    await db.acesso.create({
      data: {
        usuarioId: gerente.id,
        organizacaoId: c.org.id,
        unidadeId: c.centro.id,
        papelId: papel.id,
      },
    });
    await recusa(corpo(gerente.email), 403);
  });

  test("usuário suspenso não vira dono", async () => {
    await db.usuario.update({
      where: { id: c.diretor.id },
      data: { status: "SUSPENSO" },
    });
    await recusa(corpo(c.diretor.email), 404);
  });

  test("o Duke que já tem dono não muda de mão", async () => {
    assert.equal(
      (await importarCredencial(corpo(c.diretor.email), deps)).ok,
      true,
    );
    const r = await importarCredencial(corpo(c.outroDiretor.email), deps);
    assert.equal(r.ok === false && r.status, 409);
    const linha = await db.dukeConexaoChatgpt.findFirstOrThrow();
    assert.equal(linha.usuarioId, c.diretor.id);
  });

  test("organização informada precisa ser uma em que a pessoa tem a permissão", async () => {
    const r = await importarCredencial(
      corpo(c.diretor.email, { organizacaoId: "organizacao-de-outro" }),
      deps,
    );
    assert.equal(r.ok === false && r.status, 403);
    const ok = await importarCredencial(
      corpo(c.diretor.email, { organizacaoId: c.org.id }),
      deps,
    );
    assert.equal(ok.ok, true);
  });
});
