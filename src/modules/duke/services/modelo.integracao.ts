import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { FalhaDoMotor } from "@/server/agente/tipos";
import { db } from "@/server/db";
import { conexaoDoDono } from "@/server/ia/chatgpt-plano/conexao";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";
import { ConexaoPrecisaEntrar } from "@/server/ia/chatgpt-plano/renovacao";

import { importarCredencial } from "./importacao";
import { modeloDoDuke } from "./modelo";

const DISPONIVEIS = [
  { slug: "modelo-a", nome: "Modelo A" },
  { slug: "modelo-b", nome: "Modelo B" },
];
const deps = { modelos: async () => DISPONIVEIS };

let c: Awaited<ReturnType<typeof criarCenario>>;

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  const importada = await importarCredencial(
    { usuarioEmail: c.diretor.email, registro: registroDeTeste() },
    { jwks: async () => jwksDeTeste },
  );
  assert.equal(importada.ok, true);
});

after(async () => {
  await db.$disconnect();
});

const modeloGravado = async () =>
  (await conexaoDoDono(c.diretor.id))?.modelo ?? null;

describe("o modelo do Duke", () => {
  test("sem modelo no pedido: devolve a lista e o atual, sem mudar nada", async () => {
    const r = await modeloDoDuke({ usuarioEmail: c.diretor.email }, deps);
    assert.deepEqual(r, {
      ok: true,
      modelo: null,
      mudou: false,
      disponiveis: DISPONIVEIS,
    });
    assert.equal(await modeloGravado(), null);
  });

  test("grava um modelo da lista, com auditoria de antes e depois", async () => {
    const r = await modeloDoDuke(
      { usuarioEmail: c.diretor.email.toUpperCase(), modelo: " modelo-b " },
      deps,
    );
    assert.deepEqual(r, {
      ok: true,
      modelo: "modelo-b",
      mudou: true,
      disponiveis: DISPONIVEIS,
    });
    assert.equal(await modeloGravado(), "modelo-b");

    const registros = await db.auditoria.findMany({
      where: { entidade: "DukeConexaoChatgpt", acao: "ALTEROU" },
      orderBy: { quando: "desc" },
    });
    assert.deepEqual(registros[0].valoresAntes, { modelo: null });
    assert.deepEqual(registros[0].valoresDepois, { modelo: "modelo-b" });

    // Pedir o mesmo modelo de novo não grava nem audita outra vez.
    const repetido = await modeloDoDuke(
      { usuarioEmail: c.diretor.email, modelo: "modelo-b" },
      deps,
    );
    assert.equal(repetido.ok && repetido.mudou, false);
    assert.equal(
      await db.auditoria.count({
        where: { entidade: "DukeConexaoChatgpt", acao: "ALTEROU" },
      }),
      registros.length,
    );
  });

  test("modelo fora da lista da conta é recusado e nada muda", async () => {
    const r = await modeloDoDuke(
      { usuarioEmail: c.diretor.email, modelo: "modelo-inventado" },
      deps,
    );
    assert.deepEqual(r, {
      ok: false,
      status: 422,
      erro: "esse modelo não está na lista da conta",
      disponiveis: DISPONIVEIS,
    });
    assert.equal(await modeloGravado(), null);
  });

  test("quem não é dono de um Duke não vê lista nem muda nada", async () => {
    let consultou = false;
    const vigiado = {
      modelos: async () => {
        consultou = true;
        return DISPONIVEIS;
      },
    };
    for (const email of [c.outroDiretor.email, "ninguem@exemplo.test"]) {
      const r = await modeloDoDuke(
        { usuarioEmail: email, modelo: "modelo-a" },
        vigiado,
      );
      assert.equal(r.ok === false && r.status, 404);
    }
    assert.equal(consultou, false);
    assert.equal(await modeloGravado(), null);
  });

  test("formato inválido: 400", async () => {
    for (const ruim of [
      null,
      {},
      { usuarioEmail: "sem-arroba" },
      { usuarioEmail: c.diretor.email, modelo: "" },
      { usuarioEmail: c.diretor.email, sobrando: 1 },
    ]) {
      const r = await modeloDoDuke(ruim, deps);
      assert.equal(r.ok === false && r.status, 400);
    }
  });

  test("conexão que precisa de novo login: 409; OpenAI fora do ar: 503", async () => {
    const caiu = await modeloDoDuke(
      { usuarioEmail: c.diretor.email, modelo: "modelo-a" },
      {
        modelos: async () => {
          throw new ConexaoPrecisaEntrar();
        },
      },
    );
    assert.equal(caiu.ok === false && caiu.status, 409);

    const fora = await modeloDoDuke(
      { usuarioEmail: c.diretor.email, modelo: "modelo-a" },
      {
        modelos: async () => {
          throw new FalhaDoMotor("indisponivel", "503");
        },
      },
    );
    assert.equal(fora.ok === false && fora.status, 503);

    await db.dukeConexaoChatgpt.updateMany({
      data: { situacao: "PRECISA_ENTRAR" },
    });
    const marcada = await modeloDoDuke(
      { usuarioEmail: c.diretor.email, modelo: "modelo-a" },
      deps,
    );
    assert.equal(marcada.ok === false && marcada.status, 409);
    assert.equal(await modeloGravado(), null);
  });
});
