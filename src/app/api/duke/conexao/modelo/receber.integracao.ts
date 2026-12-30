import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import { conexaoDoDono } from "@/server/ia/chatgpt-plano/conexao";
import { prepararSegredoDeImportacao } from "@/server/ia/chatgpt-plano/segredo-de-importacao";

import { dukePronto } from "../../_costura/integracao/duke-pronto";
import { LIMITE_DO_CORPO, receberModelo } from "./receber";

const arquivoDoSegredo = path.join(
  os.tmpdir(),
  `tetteo-duke-modelo-teste-${process.pid}`,
);
const DISPONIVEIS = [
  { slug: "modelo-a", nome: "Modelo A" },
  { slug: "modelo-b", nome: "Modelo B" },
];

let pronto: Awaited<ReturnType<typeof dukePronto>>;
let segredo: string;
let consultas = 0;

const deps = {
  arquivoDoSegredo,
  modelos: async () => {
    consultas++;
    return DISPONIVEIS;
  },
};

function pedido(corpo: unknown, cabecalhos?: Record<string, string>) {
  return new Request("http://127.0.0.1:3000/api/duke/conexao/modelo", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cabecalhos ?? { "x-duke-importacao": segredo }),
    },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

beforeEach(async () => {
  pronto = await dukePronto(null);
  await prepararSegredoDeImportacao(arquivoDoSegredo);
  segredo = await readFile(arquivoDoSegredo, "utf8");
  consultas = 0;
});

after(async () => {
  await rm(arquivoDoSegredo, { force: true });
  await db.$disconnect();
});

describe("POST /api/duke/conexao/modelo", () => {
  test("sem o segredo: 401, nada consultado e nada gravado", async () => {
    const corpo = { usuarioEmail: pronto.c.diretor.email, modelo: "modelo-a" };
    const tentativas: Record<string, string>[] = [
      {},
      { "x-duke-importacao": "a".repeat(64) },
    ];
    for (const cabecalhos of tentativas) {
      const resposta = await receberModelo(pedido(corpo, cabecalhos), deps);
      assert.equal(resposta.status, 401);
    }
    assert.equal(consultas, 0);
    assert.equal((await conexaoDoDono(pronto.c.diretor.id))?.modelo, null);
  });

  test("corpo grande demais: 413; não é JSON: 400", async () => {
    const grande = JSON.stringify({
      usuarioEmail: "x".repeat(LIMITE_DO_CORPO),
    });
    assert.equal((await receberModelo(pedido(grande), deps)).status, 413);
    assert.equal(
      (await receberModelo(pedido("{isto não é json"), deps)).status,
      400,
    );
    assert.equal(consultas, 0);
  });

  test("sem modelo no pedido, lista; com modelo da lista, grava", async () => {
    const usuarioEmail = pronto.c.diretor.email;
    const lista = await receberModelo(pedido({ usuarioEmail }), deps);
    assert.equal(lista.status, 200);
    assert.deepEqual(await lista.json(), {
      ok: true,
      modelo: null,
      mudou: false,
      disponiveis: DISPONIVEIS,
    });

    const gravado = await receberModelo(
      pedido({ usuarioEmail, modelo: "modelo-b" }),
      deps,
    );
    assert.equal(gravado.status, 200);
    assert.deepEqual(await gravado.json(), {
      ok: true,
      modelo: "modelo-b",
      mudou: true,
      disponiveis: DISPONIVEIS,
    });
    assert.equal(
      (await conexaoDoDono(pronto.c.diretor.id))?.modelo,
      "modelo-b",
    );
  });

  test("modelo fora da lista: 422, com a lista para escolher", async () => {
    const resposta = await receberModelo(
      pedido({ usuarioEmail: pronto.c.diretor.email, modelo: "inventado" }),
      deps,
    );
    assert.equal(resposta.status, 422);
    assert.deepEqual(await resposta.json(), {
      ok: false,
      erro: "esse modelo não está na lista da conta",
      disponiveis: DISPONIVEIS,
    });
    assert.equal((await conexaoDoDono(pronto.c.diretor.id))?.modelo, null);
  });
});
