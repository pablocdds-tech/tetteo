import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";
import { prepararSegredoDeImportacao } from "@/server/ia/chatgpt-plano/segredo-de-importacao";

import { LIMITE_DO_CORPO, receberImportacao } from "./receber";

const arquivoDoSegredo = path.join(
  os.tmpdir(),
  `tetteo-duke-rota-teste-${process.pid}`,
);
const deps = { jwks: async () => jwksDeTeste, arquivoDoSegredo };

let c: Awaited<ReturnType<typeof criarCenario>>;
let segredo: string;

function pedido(corpo: string, cabecalhos: Record<string, string> = {}) {
  return new Request("http://127.0.0.1:3000/api/duke/conexao/importar", {
    method: "POST",
    headers: { "content-type": "application/json", ...cabecalhos },
    body: corpo,
  });
}

const corpoBom = () =>
  JSON.stringify({
    usuarioEmail: c.diretor.email,
    registro: registroDeTeste(),
  });

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  await prepararSegredoDeImportacao(arquivoDoSegredo);
  segredo = await readFile(arquivoDoSegredo, "utf8");
});

after(async () => {
  await rm(arquivoDoSegredo, { force: true });
  await db.$disconnect();
});

describe("POST /api/duke/conexao/importar", () => {
  test("sem o segredo, ou com o segredo errado: 401 e nada gravado", async () => {
    const tentativas: Record<string, string>[] = [
      {},
      { "x-duke-importacao": "a".repeat(64) },
    ];
    for (const cabecalhos of tentativas) {
      const r = await receberImportacao(pedido(corpoBom(), cabecalhos), deps);
      assert.equal(r.status, 401);
    }
    assert.equal(await db.dukeConexaoChatgpt.count(), 0);
  });

  test("com o segredo certo: grava e responde sem nenhum token", async () => {
    const corpo = corpoBom();
    const r = await receberImportacao(
      pedido(corpo, { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(r.status, 200);
    const texto = await r.text();
    assert.deepEqual(JSON.parse(texto), { ok: true, criada: true });
    const registro = JSON.parse(corpo).registro;
    assert.ok(!texto.includes(registro.access_token));
    assert.equal(await db.dukeConexaoChatgpt.count(), 1);
  });

  test("corpo grande demais: 413; JSON quebrado: 400", async () => {
    const grande = await receberImportacao(
      pedido("x".repeat(LIMITE_DO_CORPO + 1), { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(grande.status, 413);
    const quebrado = await receberImportacao(
      pedido("{não é json", { "x-duke-importacao": segredo }),
      deps,
    );
    assert.equal(quebrado.status, 400);
  });

  test("a recusa das regras sobe com o status e o motivo", async () => {
    const r = await receberImportacao(
      pedido(
        JSON.stringify({
          usuarioEmail: c.caixa.email,
          registro: registroDeTeste(),
        }),
        { "x-duke-importacao": segredo },
      ),
      deps,
    );
    assert.equal(r.status, 403);
    const dados = (await r.json()) as { ok: boolean; erro: string };
    assert.equal(dados.ok, false);
    assert.match(dados.erro, /duke\.usar/);
  });
});
