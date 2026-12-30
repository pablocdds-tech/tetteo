import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { decifrar } from "./cofre";
import {
  DukeJaTemDono,
  conexaoDaOrganizacao,
  gravarImportacao,
} from "./conexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";

let c: Awaited<ReturnType<typeof criarCenario>>;
const identidade = { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" };

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("a conexão do Duke com o ChatGPT", () => {
  test("a primeira importação cria a conexão, com os tokens cifrados", async () => {
    const registro = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro,
      identidade,
    });
    assert.equal(r.criada, true);

    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: r.id },
    });
    assert.equal(linha.organizacaoId, c.org.id);
    assert.equal(linha.usuarioId, c.diretor.id);
    assert.equal(linha.clientId, "oaiapp_teste");
    assert.equal(linha.sujeito, "sujeito-de-teste");
    assert.equal(linha.situacao, "ATIVA");
    assert.equal(linha.renovadoEm, null);
    assert.equal(linha.modelo, null);
    assert.ok(linha.escopos.includes("chatgpt.tokens.use.direct"));
    assert.equal(
      linha.expiraEm.getTime(),
      Date.parse(registro.saved_at) + 3600 * 1000,
    );

    // Nada em claro no banco.
    const tudo = JSON.stringify(linha);
    assert.ok(!tudo.includes(registro.access_token));
    assert.ok(!tudo.includes(registro.refresh_token));
    assert.ok(!tudo.includes(registro.id_token));

    // E o cofre devolve o que entrou.
    const escopo = {
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      conexaoId: r.id,
    };
    assert.equal(
      decifrar(escopo, linha.accessTokenCifrado),
      registro.access_token,
    );
    assert.equal(
      decifrar(escopo, linha.refreshTokenCifrado),
      registro.refresh_token,
    );
  });

  test("a auditoria registra a importação, sem nenhum token", async () => {
    const registro = registroDeTeste();
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro,
      identidade,
    });
    const linhas = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", entidadeId: r.id },
    });
    assert.equal(linhas.length, 1);
    assert.equal(linhas[0].acao, "CRIOU");
    assert.equal(linhas[0].usuarioId, c.diretor.id);
    const texto = JSON.stringify(linhas[0]);
    assert.ok(!texto.includes(registro.access_token));
    assert.ok(!texto.includes(registro.refresh_token));
    assert.ok(!texto.includes(registro.id_token));
  });

  test("o mesmo dono importando de novo atualiza a mesma linha e mantém o modelo", async () => {
    const primeira = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    await db.dukeConexaoChatgpt.update({
      where: { id: primeira.id },
      data: {
        modelo: "modelo-escolhido",
        situacao: "PRECISA_ENTRAR",
        ultimoErro: "invalid_grant",
        renovadoEm: new Date(),
      },
    });

    const novo = registroDeTeste({ access_token: `outro-${"b".repeat(40)}` });
    const segunda = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: novo,
      identidade,
    });
    assert.equal(segunda.criada, false);
    assert.equal(segunda.id, primeira.id);
    assert.equal(await db.dukeConexaoChatgpt.count(), 1);

    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: primeira.id },
    });
    assert.equal(linha.modelo, "modelo-escolhido");
    assert.equal(linha.situacao, "ATIVA");
    assert.equal(linha.ultimoErro, null);
    assert.equal(linha.renovadoEm, null);
    assert.equal(
      decifrar(
        {
          organizacaoId: c.org.id,
          usuarioId: c.diretor.id,
          conexaoId: linha.id,
        },
        linha.accessTokenCifrado,
      ),
      novo.access_token,
    );
  });

  test("outra pessoa não toma o Duke de quem já é dono", async () => {
    const r = await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    await assert.rejects(
      gravarImportacao({
        organizacaoId: c.org.id,
        usuarioId: c.outroDiretor.id,
        registro: registroDeTeste(),
        identidade,
      }),
      DukeJaTemDono,
    );
    const linha = await db.dukeConexaoChatgpt.findUniqueOrThrow({
      where: { id: r.id },
    });
    assert.equal(linha.usuarioId, c.diretor.id);
  });

  test("a leitura da conexão nunca traz token nem texto cifrado", async () => {
    assert.equal(await conexaoDaOrganizacao(c.org.id), null);
    await gravarImportacao({
      organizacaoId: c.org.id,
      usuarioId: c.diretor.id,
      registro: registroDeTeste(),
      identidade,
    });
    const conexao = await conexaoDaOrganizacao(c.org.id);
    assert.ok(conexao);
    assert.deepEqual(Object.keys(conexao).sort(), [
      "clientId",
      "email",
      "escopos",
      "expiraEm",
      "id",
      "modelo",
      "organizacaoId",
      "renovadoEm",
      "renovarAPartirDe",
      "situacao",
      "ultimoErro",
      "usuarioId",
    ]);
  });
});
