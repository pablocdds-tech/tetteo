import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { AVISOS } from "@/modules/duke/avisos";
import { FalhaDoMotor, type Motor } from "@/server/agente/tipos";
import { db } from "@/server/db";
import { prepararSegredoDeImportacao } from "@/server/ia/chatgpt-plano/segredo-de-importacao";

import {
  dukePronto,
  motorDeRoteiro,
  pede,
  responde,
} from "../_costura/integracao/duke-pronto";
import {
  LIMITE_DA_FOTO_DA_PROVA,
  LIMITE_DO_CORPO,
  receberProva,
} from "./receber";

const arquivoDoSegredo = path.join(
  os.tmpdir(),
  `tetteo-duke-prova-teste-${process.pid}`,
);
const AGORA = () => new Date("2026-11-04T18:00:00Z");

let pronto: Awaited<ReturnType<typeof dukePronto>>;
let segredo: string;

function pedido(corpo: unknown, cabecalhos?: Record<string, string>) {
  return new Request("http://127.0.0.1:3000/api/duke/prova", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cabecalhos ?? { "x-duke-importacao": segredo }),
    },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

const chamar = (corpo: unknown, motor: Motor) =>
  receberProva(pedido(corpo), { arquivoDoSegredo, motor, agora: AGORA });

beforeEach(async () => {
  pronto = await dukePronto();
  await prepararSegredoDeImportacao(arquivoDoSegredo);
  segredo = await readFile(arquivoDoSegredo, "utf8");
});

after(async () => {
  await rm(arquivoDoSegredo, { force: true });
  await db.$disconnect();
});

describe("POST /api/duke/prova: as travas", () => {
  test("sem o segredo, ou com o segredo errado: 401 e o modelo não é chamado", async () => {
    const { motor, pedidos } = motorDeRoteiro([responde("não chega aqui")]);
    const corpo = { usuarioEmail: pronto.c.diretor.email, pergunta: "Oi" };
    const tentativas: Record<string, string>[] = [
      {},
      { "x-duke-importacao": "a".repeat(64) },
    ];
    for (const cabecalhos of tentativas) {
      const resposta = await receberProva(pedido(corpo, cabecalhos), {
        arquivoDoSegredo,
        motor,
        agora: AGORA,
      });
      assert.equal(resposta.status, 401);
      assert.deepEqual(await resposta.json(), {
        ok: false,
        erro: "não autorizado",
      });
    }
    assert.equal(pedidos.length, 0);
  });

  test("corpo grande demais: 413; não é JSON ou formato errado: 400", async () => {
    const { motor, pedidos } = motorDeRoteiro([]);
    const email = pronto.c.diretor.email;
    const grande = JSON.stringify({
      usuarioEmail: email,
      pergunta: "x".repeat(LIMITE_DO_CORPO),
    });
    assert.equal((await chamar(grande, motor)).status, 413);
    assert.equal((await chamar("{isto não é json", motor)).status, 400);
    for (const ruim of [
      {},
      { usuarioEmail: email },
      { usuarioEmail: email, pergunta: "   " },
      { usuarioEmail: email, pergunta: "x".repeat(2_001) },
      { usuarioEmail: email, pergunta: "Oi", organizacaoId: "outra" },
    ]) {
      assert.equal((await chamar(ruim, motor)).status, 400);
    }
    assert.equal(pedidos.length, 0);
  });

  test("só o dono de um Duke pergunta: outro diretor e desconhecido levam 404", async () => {
    const { motor, pedidos } = motorDeRoteiro([]);
    for (const usuarioEmail of [
      pronto.c.outroDiretor.email,
      "ninguem@exemplo.test",
    ]) {
      const resposta = await chamar({ usuarioEmail, pergunta: "Oi" }, motor);
      assert.equal(resposta.status, 404);
    }
    assert.equal(pedidos.length, 0);
  });

  test("unidade que o dono não tem: 422, com as unidades disponíveis", async () => {
    const { motor, pedidos } = motorDeRoteiro([]);
    const resposta = await chamar(
      {
        usuarioEmail: pronto.c.diretor.email,
        pergunta: "Oi",
        unidade: "Filial de Outro",
      },
      motor,
    );
    assert.equal(resposta.status, 422);
    assert.deepEqual(await resposta.json(), {
      ok: false,
      erro: 'Não achei a unidade "Filial de Outro". Unidades disponíveis: Loja Exemplo Centro.',
    });
    assert.equal(pedidos.length, 0);
  });

  test("Duke sem modelo: 409 com o aviso, e o modelo não é chamado", async () => {
    pronto = await dukePronto(null);
    const { motor, pedidos } = motorDeRoteiro([]);
    const resposta = await chamar(
      { usuarioEmail: pronto.c.diretor.email, pergunta: "Oi" },
      motor,
    );
    assert.equal(resposta.status, 409);
    assert.deepEqual(await resposta.json(), {
      ok: false,
      erro: AVISOS.semModelo,
    });
    assert.equal(pedidos.length, 0);
  });
});

describe("POST /api/duke/prova: a resposta", () => {
  test("com unidade: a consulta roda e o resumo sai sem o resultado bruto", async () => {
    const { motor, pedidos } = motorDeRoteiro([
      pede("pedidos_em_andamento", {}),
      responde("Nenhum pedido em andamento na Loja Exemplo Centro."),
    ]);
    const resposta = await chamar(
      {
        usuarioEmail: pronto.c.diretor.email.toUpperCase(),
        pergunta: "  Tem pedido parado?  ",
        unidade: "centro",
      },
      motor,
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.ok, true);
    assert.equal(
      corpo.resposta,
      "Nenhum pedido em andamento na Loja Exemplo Centro.",
    );
    assert.equal(corpo.desfecho, "resposta");
    assert.equal(corpo.modelo, "modelo-de-teste");
    assert.equal(corpo.chamadasAoModelo, 2);
    assert.deepEqual(corpo.consumo, { entrada: 400, saida: 60 });
    assert.equal(corpo.consultas.length, 1);
    assert.equal(corpo.consultas[0].ferramenta, "pedidos_em_andamento");
    assert.equal(corpo.consultas[0].argumentos, "{}");
    assert.equal(corpo.consultas[0].ok, true);
    assert.ok(corpo.consultas[0].caracteres > 50);
    // O resumo não repete o resultado da ferramenta, só o tamanho dele.
    assert.equal(JSON.stringify(corpo).includes("pedidosEmAndamento"), false);

    // A pergunta chegou ao modelo sem os espaços das pontas.
    assert.deepEqual(pedidos[0].entrada, [
      {
        tipo: "usuario",
        partes: [{ tipo: "texto", texto: "Tem pedido parado?" }],
      },
    ]);
    assert.match(
      pedidos[0].instrucoes,
      /A unidade padrão é Loja Exemplo Centro\./,
    );
  });

  test("sem unidade e com mais de uma: a ferramenta do PDV pede a unidade e o Duke repassa", async () => {
    await db.unidade.create({
      data: {
        organizacaoId: pronto.c.org.id,
        nome: "Loja Exemplo Sul",
        codigo: "SUL",
      },
    });
    const { motor, pedidos } = motorDeRoteiro([
      pede("pedidos_em_andamento", {}),
      responde("De qual unidade: Loja Exemplo Centro ou Loja Exemplo Sul?"),
    ]);
    const resposta = await chamar(
      { usuarioEmail: pronto.c.diretor.email, pergunta: "Tem pedido parado?" },
      motor,
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.consultas[0].ok, false);
    const volta = pedidos[1].entrada.at(-1);
    assert.ok(volta?.tipo === "resultado-de-ferramenta");
    assert.deepEqual(JSON.parse(volta.saida), {
      erro: "Escolha uma unidade para continuar. Unidades disponíveis: Loja Exemplo Centro, Loja Exemplo Sul.",
    });
  });
});

describe("POST /api/duke/prova: a foto de teste", () => {
  /** Os primeiros bytes de um JPG. Não é uma imagem de verdade. */
  const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const foto = { mime: "image/jpeg", base64: JPG.toString("base64") };
  const comFoto = (extra: Record<string, unknown> = {}) => ({
    usuarioEmail: pronto.c.diretor.email,
    pergunta: "O que tem nessa imagem?",
    foto,
    ...extra,
  });

  test("a imagem vai ao modelo depois da pergunta, com a marca de foto", async () => {
    const { motor, pedidos } = motorDeRoteiro([
      responde("É um quadrado vermelho."),
    ]);
    const resposta = await chamar(comFoto(), motor);
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.resposta, "É um quadrado vermelho.");
    assert.equal(corpo.desfecho, "resposta");
    assert.equal("depois" in corpo, false);
    assert.equal("falha" in corpo, false);
    assert.deepEqual(pedidos[0].entrada, [
      {
        tipo: "usuario",
        partes: [
          { tipo: "texto", texto: "[foto] O que tem nessa imagem?" },
          { tipo: "imagem", mime: "image/jpeg", base64: foto.base64 },
        ],
      },
    ]);
    // A resposta da prova não devolve a imagem.
    assert.equal(JSON.stringify(corpo).includes(foto.base64), false);
  });

  test("a pergunta seguinte leva a conversa como fica guardada: sem a imagem", async () => {
    const { motor, pedidos } = motorDeRoteiro([
      responde("É um quadrado vermelho."),
      responde("Vermelho."),
    ]);
    const resposta = await chamar(
      comFoto({ depois: "  Qual era a cor?  " }),
      motor,
    );
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.equal(corpo.resposta, "É um quadrado vermelho.");
    assert.deepEqual(
      [corpo.depois.resposta, corpo.depois.desfecho],
      ["Vermelho.", "resposta"],
    );
    assert.equal(corpo.depois.chamadasAoModelo, 1);

    const segunda = pedidos[1].entrada;
    assert.deepEqual(segunda[0], {
      tipo: "usuario",
      partes: [{ tipo: "texto", texto: "[foto] O que tem nessa imagem?" }],
    });
    assert.deepEqual(segunda.at(-1), {
      tipo: "usuario",
      partes: [{ tipo: "texto", texto: "Qual era a cor?" }],
    });
    // Entre uma e outra, o que o modelo devolveu na primeira rodada.
    assert.equal(segunda.length, 3);
    assert.equal(segunda[1].tipo, "saida-do-modelo");
    assert.equal(JSON.stringify(segunda).includes(foto.base64), false);
  });

  test("se a primeira não teve resposta, a seguinte não roda, e a prova diz qual foi a falha", async () => {
    const { motor, pedidos } = motorDeRoteiro([
      new FalhaDoMotor(
        "capacidade-nao-suportada",
        "subscription_sharing_unsupported_capability",
      ),
    ]);
    const resposta = await chamar(comFoto({ depois: "E a cor?" }), motor);
    assert.equal(resposta.status, 200);
    const corpo = await resposta.json();
    assert.deepEqual(
      [corpo.desfecho, corpo.falha, corpo.resposta, corpo.depois],
      ["falha", "capacidade-nao-suportada", AVISOS.problemaInterno, null],
    );
    assert.equal(pedidos.length, 1);
  });

  test("foto que não é a imagem que diz ser: 400, e o modelo não é chamado", async () => {
    const { motor, pedidos } = motorDeRoteiro([]);
    const grande = Buffer.concat([
      JPG,
      Buffer.alloc(LIMITE_DA_FOTO_DA_PROVA - JPG.length + 1),
    ]);
    for (const ruim of [
      // Os bytes são de um JPG; o tipo declarado, não.
      { mime: "image/png", base64: foto.base64 },
      {
        mime: "image/jpeg",
        base64: Buffer.from("%PDF-1.7").toString("base64"),
      },
      // Um byte acima do limite.
      { mime: "image/jpeg", base64: grande.toString("base64") },
      // Base64 que não volta igual depois de lido.
      { mime: "image/jpeg", base64: `${foto.base64.slice(0, -3)}B==` },
    ]) {
      const resposta = await chamar(comFoto({ foto: ruim }), motor);
      assert.equal(resposta.status, 400);
      assert.deepEqual(await resposta.json(), {
        ok: false,
        erro: "foto inválida: use JPG, PNG ou WebP de até 1 MB",
      });
    }
    // Tipo fora da lista, campo a mais e base64 com caractere estranho: formato.
    for (const ruim of [
      { mime: "image/gif", base64: foto.base64 },
      { ...foto, url: "https://exemplo.test/foto.jpg" },
      { mime: "image/jpeg", base64: "não é base64!" },
    ]) {
      const resposta = await chamar(comFoto({ foto: ruim }), motor);
      assert.equal(resposta.status, 400);
      assert.deepEqual(await resposta.json(), {
        ok: false,
        erro: "formato inválido",
      });
    }
    assert.equal(pedidos.length, 0);
  });

  test("foto de exatamente 1 MB passa pela porta e chega ao modelo", async () => {
    const { motor, pedidos } = motorDeRoteiro([responde("Vi.")]);
    const noLimite = Buffer.concat([
      JPG,
      Buffer.alloc(LIMITE_DA_FOTO_DA_PROVA - JPG.length),
    ]);
    const resposta = await chamar(
      comFoto({
        foto: { mime: "image/jpeg", base64: noLimite.toString("base64") },
      }),
      motor,
    );
    assert.equal(resposta.status, 200);
    assert.equal(pedidos.length, 1);
  });
});
