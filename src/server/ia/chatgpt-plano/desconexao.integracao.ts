import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { gravarImportacao } from "./conexao";
import { desconectarConexao } from "./desconexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";
import { ConexaoPrecisaEntrar, tokenDeAcesso } from "./renovacao";

let c: Awaited<ReturnType<typeof criarCenario>>;
let conexaoId: string;
let original: ReturnType<typeof registroDeTeste>;

const IDENTIDADE = { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" };

const linha = () =>
  db.dukeConexaoChatgpt.findUniqueOrThrow({ where: { id: conexaoId } });

/** Uma revogação de mentira: guarda o que recebeu e responde o combinado. */
function revogador(confirma: boolean) {
  const chamadas: { clientId: string; refreshToken: string }[] = [];
  return {
    chamadas,
    revogar: async (d: { clientId: string; refreshToken: string }) => {
      chamadas.push(d);
      return confirma;
    },
  };
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  original = registroDeTeste();
  const r = await gravarImportacao({
    organizacaoId: c.org.id,
    usuarioId: c.diretor.id,
    registro: original,
    identidade: IDENTIDADE,
  });
  conexaoId = r.id;
});

after(async () => {
  await db.$disconnect();
});

describe("desconectar o Duke do ChatGPT", () => {
  test("revoga a sessão com o token guardado e apaga os três tokens", async () => {
    const { revogar, chamadas } = revogador(true);
    const resultado = await desconectarConexao(conexaoId, { revogar });

    assert.deepEqual(resultado, { tipo: "desconectada", revogada: true });
    assert.deepEqual(chamadas, [
      { clientId: original.client_id, refreshToken: original.refresh_token },
    ]);

    const depois = await linha();
    assert.equal(depois.situacao, "DESCONECTADA");
    assert.equal(depois.accessTokenCifrado, "");
    assert.equal(depois.refreshTokenCifrado, "");
    assert.equal(depois.idTokenCifrado, null);
    assert.equal(depois.ultimoErro, null);
    // O dono, a organização e o client_id ficam: entrar de novo não muda o dono.
    assert.equal(depois.usuarioId, c.diretor.id);
    assert.equal(depois.organizacaoId, c.org.id);
    assert.equal(depois.clientId, original.client_id);
  });

  test("sem a confirmação da OpenAI, apaga do mesmo jeito e deixa o aviso", async () => {
    const { revogar } = revogador(false);
    const resultado = await desconectarConexao(conexaoId, { revogar });

    assert.deepEqual(resultado, { tipo: "desconectada", revogada: false });
    const depois = await linha();
    assert.equal(depois.situacao, "DESCONECTADA");
    assert.equal(depois.refreshTokenCifrado, "");
    assert.equal(depois.ultimoErro, "revogacao_nao_confirmada");
  });

  test("a auditoria guarda a mudança de situação, e nenhum token", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });

    const registros = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: conexaoId },
      orderBy: { quando: "asc" },
    });
    const ultimo = registros.at(-1);
    assert.ok(ultimo);
    assert.deepEqual(ultimo.valoresAntes, { situacao: "ATIVA" });
    assert.deepEqual(ultimo.valoresDepois, {
      situacao: "DESCONECTADA",
      revogada: true,
    });
    const texto = JSON.stringify(registros);
    assert.ok(!texto.includes(original.refresh_token));
    assert.ok(!texto.includes(original.access_token));
  });

  test("depois de desconectar, ninguém consegue um token de acesso", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });
    let renovacoes = 0;
    await assert.rejects(
      tokenDeAcesso(
        conexaoId,
        { forcar: true },
        {
          renovar: async () => {
            renovacoes++;
            throw new Error("não devia renovar");
          },
        },
      ),
      ConexaoPrecisaEntrar,
    );
    assert.equal(renovacoes, 0);
  });

  test("desconectar duas vezes não chama a OpenAI de novo", async () => {
    const { revogar, chamadas } = revogador(true);
    await desconectarConexao(conexaoId, { revogar });
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "ja-desconectada",
    });
    assert.equal(chamadas.length, 1);
  });

  test("conexão que já tinha caído também é revogada e apagada", async () => {
    await db.dukeConexaoChatgpt.update({
      where: { id: conexaoId },
      data: { situacao: "PRECISA_ENTRAR", ultimoErro: "invalid_grant" },
    });
    const { revogar, chamadas } = revogador(true);
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "desconectada",
      revogada: true,
    });
    assert.equal(chamadas.length, 1);
    assert.equal((await linha()).refreshTokenCifrado, "");
  });

  test("token que não decifra: apaga sem chamar a OpenAI", async () => {
    await db.dukeConexaoChatgpt.update({
      where: { id: conexaoId },
      data: { refreshTokenCifrado: "não é um texto cifrado" },
    });
    const { revogar, chamadas } = revogador(true);
    assert.deepEqual(await desconectarConexao(conexaoId, { revogar }), {
      tipo: "desconectada",
      revogada: false,
    });
    assert.equal(chamadas.length, 0);
    assert.equal((await linha()).situacao, "DESCONECTADA");
  });

  test("entraram de novo durante a desconexão: a credencial nova não é apagada", async () => {
    const nova = registroDeTeste();
    const resultado = await desconectarConexao(conexaoId, {
      // Enquanto a OpenAI revoga a sessão antiga, chega uma credencial nova.
      revogar: async () => {
        await gravarImportacao({
          organizacaoId: c.org.id,
          usuarioId: c.diretor.id,
          registro: nova,
          identidade: IDENTIDADE,
        });
        return true;
      },
    });

    assert.deepEqual(resultado, { tipo: "mudou" });
    const depois = await linha();
    assert.equal(depois.situacao, "ATIVA");
    assert.notEqual(depois.refreshTokenCifrado, "");
    assert.notEqual(depois.accessTokenCifrado, "");
    // Nada foi desconectado, então a auditoria não diz que foi.
    const registros = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: conexaoId },
    });
    assert.ok(
      !JSON.stringify(registros.map((r) => r.valoresDepois)).includes(
        "DESCONECTADA",
      ),
    );
  });

  test("conexão que não existe", async () => {
    assert.deepEqual(
      await desconectarConexao("00000000-0000-0000-0000-000000000000", {
        revogar: revogador(true).revogar,
      }),
      { tipo: "sem-conexao" },
    );
  });

  test("entrar de novo depois de desconectar reativa a MESMA conexão, do mesmo dono", async () => {
    await desconectarConexao(conexaoId, { revogar: revogador(true).revogar });
    const outra = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: outra,
      identidade: IDENTIDADE,
    });
    assert.deepEqual(r, { id: conexaoId, criada: false });
    const depois = await linha();
    assert.equal(depois.situacao, "ATIVA");
    assert.equal(depois.ultimoErro, null);
    assert.notEqual(depois.refreshTokenCifrado, "");
  });
});
