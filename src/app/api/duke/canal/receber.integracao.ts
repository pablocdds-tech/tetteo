import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { canalComSegredo, canalDoDono } from "@/modules/duke/services/canal";
import {
  aparelhoPareado,
  tentarParear,
} from "@/modules/duke/services/pareamento";
import { db } from "@/server/db";
import { prepararSegredoDeImportacao } from "@/server/ia/chatgpt-plano/segredo-de-importacao";

import {
  canalPronto,
  CONTATO_DO_DONO,
  dukePronto,
  evolutionDeMentira,
  INSTANCIA_DE_TESTE,
  TELEFONE_DO_DONO,
} from "../_costura/integracao/duke-pronto";
import { LIMITE_DO_CORPO, receberCanal } from "./receber";

const arquivoDoSegredo = path.join(
  os.tmpdir(),
  `tetteo-duke-canal-teste-${process.pid}`,
);
const ENV = {
  APP_URL: "https://app.exemplo.test",
  EVOLUTION_URL: "http://evolution.invalid",
  AV_EVOLUTION_API_KEY: "chave-administrativa-ficticia",
};
const AGORA = new Date("2026-11-04T18:00:00Z");

let pronto: Awaited<ReturnType<typeof dukePronto>>;
let segredo: string;
let evolution: ReturnType<typeof evolutionDeMentira>;

async function chamar(
  corpo: Record<string, unknown> | string,
  d: { cabecalhos?: Record<string, string>; env?: Record<string, string> } = {},
) {
  const resposta = await receberCanal(
    new Request("http://127.0.0.1:3000/api/duke/canal", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(d.cabecalhos ?? { "x-duke-importacao": segredo }),
      },
      body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    }),
    {
      arquivoDoSegredo,
      provedor: evolution.provedor,
      env: d.env ?? ENV,
      agora: () => AGORA,
    },
  );
  return { status: resposta.status, corpo: await resposta.json() };
}

const doDono = (acao: string, extra: Record<string, unknown> = {}) => ({
  usuarioEmail: pronto.c.diretor.email,
  acao,
  ...extra,
});

beforeEach(async () => {
  pronto = await dukePronto();
  evolution = evolutionDeMentira();
  await prepararSegredoDeImportacao(arquivoDoSegredo);
  segredo = await readFile(arquivoDoSegredo, "utf8");
});

after(async () => {
  await rm(arquivoDoSegredo, { force: true });
  await db.$disconnect();
});

describe("POST /api/duke/canal: as travas", () => {
  test("sem o segredo da subida: 401, e nada é feito", async () => {
    const tentativas: Record<string, string>[] = [
      {},
      { "x-duke-importacao": "a".repeat(64) },
    ];
    for (const cabecalhos of tentativas) {
      const r = await chamar(
        doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
        {
          cabecalhos,
        },
      );
      assert.equal(r.status, 401);
    }
    assert.equal(await db.dukeCanalWhatsapp.count(), 0);
    assert.equal(evolution.configurados.length, 0);
  });

  test("corpo grande, que não é JSON ou fora do formato: 413 e 400", async () => {
    const grande = JSON.stringify(
      doDono("situacao", { unidade: "x".repeat(LIMITE_DO_CORPO) }),
    );
    assert.equal((await chamar(grande)).status, 413);
    assert.equal((await chamar("{isto não é json")).status, 400);
    for (const ruim of [
      { usuarioEmail: pronto.c.diretor.email },
      doDono("apagar"),
      doDono("ligar", { instancia: "com espaço" }),
      doDono("situacao", { organizacaoId: "outra" }),
    ]) {
      assert.equal((await chamar(ruim)).status, 400);
    }
  });

  test("só o dono de um Duke passa: outro diretor e desconhecido levam 404", async () => {
    for (const usuarioEmail of [
      pronto.c.outroDiretor.email,
      "ninguem@exemplo.test",
    ]) {
      const r = await chamar({
        usuarioEmail,
        acao: "ligar",
        instancia: INSTANCIA_DE_TESTE,
      });
      assert.equal(r.status, 404);
    }
    assert.equal(await db.dukeCanalWhatsapp.count(), 0);
  });
});

describe("POST /api/duke/canal: ligar o número", () => {
  test("grava o canal e aponta o webhook da instância para o Duke, com o segredo", async () => {
    const r = await chamar(doDono("ligar", { instancia: INSTANCIA_DE_TESTE }));
    assert.deepEqual(r, {
      status: 200,
      corpo: { ok: true, instancia: INSTANCIA_DE_TESTE, criado: true },
    });

    const canal = await canalDoDono(pronto.c.diretor.id);
    assert.ok(canal);
    const guardado = await canalComSegredo(canal.id);
    assert.deepEqual(evolution.configurados, [
      {
        url: `https://app.exemplo.test/api/duke/whatsapp/${canal.id}`,
        senha: guardado?.segredo,
        eventos: ["MESSAGES_UPSERT"],
      },
    ]);
    // A instância certa foi configurada, e a resposta não leva o segredo.
    assert.ok(evolution.instancias.every((i) => i === INSTANCIA_DE_TESTE));
    assert.equal(JSON.stringify(r).includes(guardado?.segredo ?? "-"), false);

    // Ligar de novo, com o webhook já no Duke, só troca o segredo.
    const de_novo = await chamar(
      doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
    );
    assert.equal(de_novo.status, 200);
    assert.equal(de_novo.corpo.criado, false);
    assert.equal(evolution.configurados.length, 2);
    assert.notEqual(
      evolution.configurados[1].senha,
      evolution.configurados[0].senha,
    );
  });

  test("instância que já entrega a outro sistema só troca com a confirmação", async () => {
    evolution.estado.webhook = {
      ativo: true,
      url: `https://app.exemplo.test/api/atendimento/evolution/${randomUUID()}`,
      eventos: ["MESSAGES_UPSERT"],
      comSenha: true,
    };
    const semConfirmar = await chamar(
      doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
    );
    assert.equal(semConfirmar.status, 409);
    assert.match(
      semConfirmar.corpo.erro,
      /já entrega as mensagens a outro sistema/,
    );
    assert.equal(await db.dukeCanalWhatsapp.count(), 0);
    assert.equal(evolution.configurados.length, 0);

    const confirmando = await chamar(
      doDono("ligar", { instancia: INSTANCIA_DE_TESTE, substituir: true }),
    );
    assert.equal(confirmando.status, 200);
    assert.equal(evolution.configurados.length, 1);
  });

  test("sem instância, sem Evolution, sem https ou com o Evolution recusando", async () => {
    assert.equal((await chamar(doDono("ligar"))).status, 400);

    const semEvolution = await receberCanal(
      new Request("http://127.0.0.1:3000/api/duke/canal", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-duke-importacao": segredo,
        },
        body: JSON.stringify(
          doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
        ),
      }),
      { arquivoDoSegredo, env: { APP_URL: ENV.APP_URL } },
    );
    assert.equal(semEvolution.status, 503);

    const semHttps = await chamar(
      doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
      { env: { ...ENV, APP_URL: "http://localhost:3000" } },
    );
    assert.equal(semHttps.status, 503);
    assert.match(semHttps.corpo.erro, /precisa ser https/);

    evolution.estado.aceitaWebhook = false;
    const recusado = await chamar(
      doDono("ligar", { instancia: INSTANCIA_DE_TESTE }),
    );
    assert.equal(recusado.status, 502);
    assert.match(recusado.corpo.erro, /repita o comando/);
  });

  test("instância reservada a outra parte do Tetteo é recusada", async () => {
    const r = await chamar(doDono("ligar", { instancia: INSTANCIA_DE_TESTE }), {
      env: { ...ENV, EVOLUTION_INSTANCIA: INSTANCIA_DE_TESTE },
    });
    assert.equal(r.status, 409);
    assert.equal(evolution.configurados.length, 0);
  });
});

describe("POST /api/duke/canal: parear, pausar e a unidade", () => {
  test("antes de ligar um número, só a situação responde", async () => {
    const situacao = await chamar(doDono("situacao"));
    assert.equal(situacao.status, 200);
    assert.deepEqual(
      [situacao.corpo.canal, situacao.corpo.aparelho, situacao.corpo.modelo],
      [null, null, "modelo-de-teste"],
    );
    for (const acao of [
      "parear",
      "desparear",
      "pausar",
      "retomar",
      "unidade",
    ]) {
      assert.equal((await chamar(doDono(acao))).status, 409, acao);
    }
  });

  test("gera o código, mostra o aparelho só pelos últimos dígitos e despareia", async () => {
    await chamar(doDono("ligar", { instancia: INSTANCIA_DE_TESTE }));
    const canal = await canalDoDono(pronto.c.diretor.id);
    assert.ok(canal);

    const pareando = await chamar(doDono("parear"));
    assert.equal(pareando.status, 200);
    assert.match(pareando.corpo.codigo, /^\d{6}$/);
    assert.equal(pareando.corpo.validoAte, "2026-11-04T18:10:00.000Z");

    assert.equal(
      await tentarParear({
        canalId: canal.id,
        codigo: pareando.corpo.codigo,
        telefone: TELEFONE_DO_DONO,
        contato: CONTATO_DO_DONO,
        agora: AGORA,
      }),
      "pareado",
    );
    const situacao = await chamar(doDono("situacao"));
    assert.equal(situacao.corpo.aparelho, "(11) •••••-5678");
    assert.equal(JSON.stringify(situacao).includes(TELEFONE_DO_DONO), false);
    assert.deepEqual(
      [
        situacao.corpo.canal.instancia,
        situacao.corpo.canal.pausado,
        situacao.corpo.canal.numeroConectado,
        situacao.corpo.canal.webhookNoDuke,
      ],
      [INSTANCIA_DE_TESTE, false, true, true],
    );

    const despareado = await chamar(doDono("desparear"));
    assert.deepEqual(despareado.corpo, { ok: true, revogados: 1 });
    assert.equal(await aparelhoPareado(canal.id), null);
  });

  test("pausa, retoma e escolhe a unidade padrão pelo nome", async () => {
    const preparado = await canalPronto();
    const { canal } = preparado;
    const dono = { usuarioEmail: preparado.c.diretor.email };

    assert.deepEqual((await chamar({ ...dono, acao: "pausar" })).corpo, {
      ok: true,
      pausado: true,
    });
    assert.equal((await canalDoDono(canal.usuarioId))?.pausado, true);
    assert.deepEqual((await chamar({ ...dono, acao: "retomar" })).corpo, {
      ok: true,
      pausado: false,
    });

    assert.equal((await chamar({ ...dono, acao: "unidade" })).status, 400);
    const naoAchou = await chamar({
      ...dono,
      acao: "unidade",
      unidade: "Filial X",
    });
    assert.equal(naoAchou.status, 422);
    assert.match(
      naoAchou.corpo.erro,
      /Unidades disponíveis: Loja Exemplo Centro/,
    );

    const escolhida = await chamar({
      ...dono,
      acao: "unidade",
      unidade: "centro",
    });
    assert.deepEqual(escolhida.corpo, {
      ok: true,
      unidadePadrao: "Loja Exemplo Centro",
    });
    assert.equal(
      (await chamar({ ...dono, acao: "situacao" })).corpo.canal.unidadePadrao,
      "Loja Exemplo Centro",
    );
    const limpa = await chamar({ ...dono, acao: "unidade", unidade: null });
    assert.deepEqual(limpa.corpo, { ok: true, unidadePadrao: null });
    assert.equal((await canalDoDono(canal.usuarioId))?.unidadePadraoId, null);
  });
});
