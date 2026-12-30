import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, test } from "node:test";

import type { ItemDeEntrada } from "@/server/agente/tipos";
import { db } from "@/server/db";
import { limparBanco } from "@/server/ia/chatgpt-plano/integracao/cenario";

import {
  conversaParaResponder,
  encerrarConversa,
  gravarTurno,
} from "./conversa";
import {
  chegouMensagemNova,
  concluirLote,
  devolverLote,
  falharLote,
  recuperarVencidos,
  registrarEvento,
  reservarLote,
  RESERVA_DO_LOTE_MS,
} from "./fila";
import {
  descartarPendentes,
  enfileirarSaida,
  incertasParaConferir,
  marcarInterrompidas,
  registrarConferencia,
  registrarEnvio,
  reservarSaida,
  RESERVA_DO_ENVIO_MS,
} from "./saidas";

/**
 * A fila, a conversa e os envios não têm relação com o Kernel: um
 * identificador de canal qualquer basta para os testes.
 */

const AGORA = new Date("2026-11-04T18:00:00Z");
const depois = (ms: number) => new Date(AGORA.getTime() + ms);

let canalId: string;

/** `criadoEm` é o relógio do banco; os testes o fixam para controlar o tempo. */
async function recebida(
  idExterno: string,
  texto: string,
  criadoEm: Date = AGORA,
  canal: string = canalId,
) {
  const { id } = await registrarEvento({
    canalId: canal,
    idExterno,
    tipo: "TEXTO",
    texto,
    recebidoEm: criadoEm,
  });
  assert.ok(id);
  await db.dukeEvento.update({ where: { id }, data: { criadoEm } });
  return id;
}

const situacoes = async () =>
  (
    await db.dukeEvento.findMany({
      orderBy: { idExterno: "asc" },
      select: { idExterno: true, situacao: true, tentativas: true },
    })
  ).map((e) => `${e.idExterno}:${e.situacao}:${e.tentativas}`);

beforeEach(async () => {
  await limparBanco();
  canalId = randomUUID();
});

after(async () => {
  await db.$disconnect();
});

describe("a fila de mensagens recebidas", () => {
  test("a mesma mensagem duas vezes gera um evento só", async () => {
    const primeira = await registrarEvento({
      canalId,
      idExterno: "m1",
      tipo: "TEXTO",
      texto: "oi",
      recebidoEm: AGORA,
    });
    const repetida = await registrarEvento({
      canalId,
      idExterno: "m1",
      tipo: "TEXTO",
      texto: "oi",
      recebidoEm: AGORA,
    });
    assert.equal(primeira.duplicado, false);
    assert.deepEqual(repetida, { id: null, duplicado: true });
    assert.equal(await db.dukeEvento.count(), 1);
    // O mesmo identificador em outro canal é outra mensagem.
    const outroCanal = await registrarEvento({
      canalId: randomUUID(),
      idExterno: "m1",
      tipo: "TEXTO",
      texto: "oi",
      recebidoEm: AGORA,
    });
    assert.equal(outroCanal.duplicado, false);
  });

  test("mensagem ignorada fica registrada sem o texto e não entra em lote", async () => {
    await registrarEvento({
      canalId,
      idExterno: "antiga",
      tipo: "TEXTO",
      texto: "conteúdo que não deve ficar",
      recebidoEm: AGORA,
      ignorado: "antiga",
    });
    const linha = await db.dukeEvento.findFirstOrThrow();
    assert.deepEqual(
      [linha.situacao, linha.motivo, linha.texto],
      ["IGNORADO", "antiga", null],
    );
    assert.equal(
      await reservarLote({ dono: "w", agora: depois(60_000) }),
      null,
    );
  });

  test("espera o silêncio e leva todas as mensagens do canal, em ordem", async () => {
    await recebida("m1", "Quanto vendi ontem?", AGORA);
    await recebida("m2", "e anteontem?", depois(2_000));

    // A última chegou há menos de 4 segundos: ainda pode vir mais.
    assert.equal(await reservarLote({ dono: "w", agora: depois(5_000) }), null);

    const lote = await reservarLote({ dono: "w", agora: depois(6_000) });
    assert.equal(lote?.canalId, canalId);
    assert.deepEqual(
      lote?.eventos.map((e) => [e.idExterno, e.texto, e.tentativas]),
      [
        ["m1", "Quanto vendi ontem?", 1],
        ["m2", "e anteontem?", 1],
      ],
    );
  });

  test("duas réplicas não levam o mesmo lote, e um canal não espera o outro", async () => {
    const outroCanal = randomUUID();
    await recebida("m1", "oi", AGORA);
    await recebida("x1", "olá", AGORA, outroCanal);

    const [a, b] = await Promise.all([
      reservarLote({ dono: "replica-a", agora: depois(10_000) }),
      reservarLote({ dono: "replica-b", agora: depois(10_000) }),
    ]);
    const levados = [a, b].flatMap((lote) =>
      lote ? lote.eventos.map((e) => e.idExterno) : [],
    );
    // Cada mensagem foi levada uma vez só.
    assert.deepEqual([...levados].sort(), ["m1", "x1"]);
    assert.equal(
      await reservarLote({ dono: "c", agora: depois(10_000) }),
      null,
    );

    // Mensagem nova no mesmo canal espera o lote em curso terminar.
    await recebida("m2", "mais uma", depois(11_000));
    assert.equal(await chegouMensagemNova(canalId), true);
    assert.equal(
      await reservarLote({ dono: "c", agora: depois(20_000) }),
      null,
    );
  });

  test("concluir, devolver sem contar tentativa e desistir na terceira falha", async () => {
    await recebida("m1", "oi", AGORA);
    let lote = await reservarLote({ dono: "w", agora: depois(10_000) });
    assert.ok(lote);

    // Chegou mensagem nova no meio: o lote volta sem gastar a tentativa.
    await devolverLote(lote.eventos);
    assert.deepEqual(await situacoes(), ["m1:RECEBIDO:0"]);

    // Duas falhas voltam à fila; a terceira desiste.
    for (const esperado of [false, false, true]) {
      lote = await reservarLote({ dono: "w", agora: depois(10_000) });
      assert.ok(lote);
      const { desistiu } = await falharLote(lote.eventos, depois(11_000));
      assert.equal(desistiu, esperado);
    }
    assert.deepEqual(await situacoes(), ["m1:FALHOU:3"]);
    assert.equal(
      (await db.dukeEvento.findFirstOrThrow()).motivo,
      "falhas-seguidas",
    );

    await recebida("m2", "outra", AGORA);
    lote = await reservarLote({ dono: "w", agora: depois(10_000) });
    assert.ok(lote);
    await concluirLote(lote.eventos, {
      situacao: "RESPONDIDO",
      agora: depois(12_000),
    });
    assert.deepEqual(await situacoes(), ["m1:FALHOU:3", "m2:RESPONDIDO:1"]);
    assert.equal(await chegouMensagemNova(canalId), false);
  });

  test("reserva vencida volta à fila; na terceira, é encerrada como falha", async () => {
    await recebida("m1", "oi", AGORA);
    let relogio = depois(10_000);
    for (let tentativa = 1; tentativa <= 3; tentativa++) {
      assert.ok(await reservarLote({ dono: "w", agora: relogio }));
      // Dentro da reserva, nada é mexido.
      assert.deepEqual(await recuperarVencidos(relogio), []);
      relogio = new Date(relogio.getTime() + RESERVA_DO_LOTE_MS);
      const desistiram = await recuperarVencidos(relogio);
      assert.deepEqual(desistiram, tentativa < 3 ? [] : [canalId]);
    }
    assert.deepEqual(await situacoes(), ["m1:FALHOU:3"]);
    assert.equal(
      (await db.dukeEvento.findFirstOrThrow()).motivo,
      "reserva-vencida",
    );
  });
});

describe("a conversa e o registro", () => {
  const dono = (texto: string): ItemDeEntrada => ({
    tipo: "usuario",
    partes: [{ tipo: "texto", texto }],
  });

  test("continua o assunto, recomeça a pedido e depois de 3 horas de silêncio", async () => {
    const primeira = await conversaParaResponder({
      canalId,
      agora: AGORA,
      recomecar: false,
    });
    assert.equal(primeira.nova, true);
    assert.deepEqual(primeira.conversa.itens, []);

    const mesma = await conversaParaResponder({
      canalId,
      agora: depois(60_000),
      recomecar: false,
    });
    assert.equal(mesma.nova, false);
    assert.equal(mesma.conversa.id, primeira.conversa.id);

    const aPedido = await conversaParaResponder({
      canalId,
      agora: depois(120_000),
      recomecar: true,
    });
    assert.equal(aPedido.nova, true);
    assert.notEqual(aPedido.conversa.id, primeira.conversa.id);

    const tresHoras = 3 * 60 * 60_000;
    const porSilencio = await conversaParaResponder({
      canalId,
      agora: depois(120_000 + tresHoras + 1),
      recomecar: false,
    });
    assert.equal(porSilencio.nova, true);

    const motivos = (
      await db.dukeConversa.findMany({ orderBy: { iniciadaEm: "asc" } })
    ).map((conversa) => conversa.motivoDoEncerramento);
    assert.deepEqual(motivos, ["PEDIDO", "SILENCIO", null]);
    // Só uma conversa fica aberta por canal.
    assert.equal(
      await db.dukeConversa.count({ where: { canalId, encerradaEm: null } }),
      1,
    );
  });

  test("gravar o turno acrescenta os itens do modelo e numera o registro", async () => {
    const { conversa } = await conversaParaResponder({
      canalId,
      agora: AGORA,
      recomecar: false,
    });
    const saidaDoModelo: ItemDeEntrada = {
      tipo: "saida-do-modelo",
      itens: [{ type: "reasoning", encrypted_content: "opaco" }],
    };
    await gravarTurno({
      conversaId: conversa.id,
      agora: depois(5_000),
      itensNovos: [dono("Quanto vendi ontem?"), saidaDoModelo],
      mensagens: [
        { direcao: "ENTRADA", tipo: "TEXTO", texto: "Quanto vendi ontem?" },
        {
          direcao: "INTERNA",
          tipo: "FERRAMENTA",
          ferramenta: "vendas_do_periodo",
          entrada: '{"de":"2026-11-03","ate":"2026-11-03"}',
          resultado: '{"total":{"centavos":100}}',
          ok: true,
          duracaoMs: 35,
        },
        {
          direcao: "SAIDA",
          tipo: "TEXTO",
          texto: "Vendeu R$ 1,00.",
          modelo: "modelo-de-teste",
          tokensDeEntrada: 300,
          tokensDeSaida: 20,
        },
      ],
    });
    // Um turno sem resposta do modelo só registra; a conversa não cresce.
    await gravarTurno({
      conversaId: conversa.id,
      agora: depois(9_000),
      itensNovos: [],
      mensagens: [{ direcao: "SAIDA", tipo: "AVISO", texto: "Parei." }],
    });

    const { conversa: relida, nova } = await conversaParaResponder({
      canalId,
      agora: depois(10_000),
      recomecar: false,
    });
    assert.equal(nova, false);
    // O que o modelo devolveu volta exatamente como veio.
    assert.deepEqual(relida.itens, [
      dono("Quanto vendi ontem?"),
      saidaDoModelo,
    ]);
    assert.deepEqual(relida.ultimaMensagemEm, depois(9_000));

    const registro = await db.dukeMensagem.findMany({
      where: { conversaId: conversa.id },
      orderBy: { ordem: "asc" },
    });
    assert.deepEqual(
      registro.map((m) => [m.ordem, m.direcao, m.tipo]),
      [
        [1, "ENTRADA", "TEXTO"],
        [2, "INTERNA", "FERRAMENTA"],
        [3, "SAIDA", "TEXTO"],
        [4, "SAIDA", "AVISO"],
      ],
    );
    assert.deepEqual(
      [registro[1].ferramenta, registro[1].ok, registro[1].duracaoMs],
      ["vendas_do_periodo", true, 35],
    );
    assert.deepEqual(
      [
        registro[2].modelo,
        registro[2].tokensDeEntrada,
        registro[2].tokensDeSaida,
      ],
      ["modelo-de-teste", 300, 20],
    );

    await encerrarConversa(conversa.id, "TAMANHO", depois(11_000));
    const depoisDeEncerrar = await conversaParaResponder({
      canalId,
      agora: depois(12_000),
      recomecar: false,
    });
    assert.equal(depoisDeEncerrar.nova, true);
  });
});

describe("os envios ao aparelho pareado", () => {
  const enfileirar = (origem: string, texto: string, agora = AGORA) =>
    enfileirarSaida({ canalId, origem, texto, agora });

  test("enfileira no jeito do WhatsApp, em partes, sem repetir a mesma origem", async () => {
    assert.equal(await enfileirar("evento:1", "Vendeu **R$ 10,00** hoje."), 1);
    // A mesma origem de novo (uma segunda réplica, por exemplo) não duplica.
    assert.equal(await enfileirar("evento:1", "Vendeu **R$ 10,00** hoje."), 0);
    assert.equal(await enfileirar("evento:2", "   "), 0);

    const longa = Array.from(
      { length: 300 },
      (_, i) => `Frase ${i} do Duke.`,
    ).join(" ");
    const partes = await enfileirar("evento:3", longa);
    assert.ok(partes > 1);

    const fila = await db.dukeSaida.findMany({
      orderBy: [{ criadoEm: "asc" }, { chave: "asc" }],
    });
    assert.equal(fila[0].texto, "Vendeu *R$ 10,00* hoje.");
    assert.deepEqual(
      fila.map((s) => s.chave),
      [
        "evento:1:1",
        ...Array.from({ length: partes }, (_, i) => `evento:3:${i + 1}`),
      ],
    );
    for (const saida of fila) assert.ok(saida.texto.length <= 3_500);
    // As partes saem com 1 segundo entre uma e outra.
    assert.equal(
      fila[2].enviarApos.getTime() - fila[1].enviarApos.getTime(),
      1_000,
    );
  });

  test("sai um envio de cada vez por canal, em ordem", async () => {
    await enfileirar("evento:1", "primeira");
    await enfileirar("evento:2", "segunda", depois(10));

    const primeira = await reservarSaida(depois(100));
    assert.equal(primeira?.texto, "primeira");
    assert.equal(primeira?.tentativas, 1);
    // Com um envio em curso, o seguinte espera — mesmo para outra réplica.
    assert.equal(await reservarSaida(depois(200)), null);

    assert.equal(
      await registrarEnvio(
        primeira,
        { tipo: "aceito", idMensagem: "wa-1" },
        depois(300),
      ),
      "ENVIADO",
    );
    const segunda = await reservarSaida(depois(400));
    assert.equal(segunda?.texto, "segunda");
    // Ainda não é hora da parte que tem espera.
    await enfileirar("evento:3", "terceira", depois(60_000));
    assert.ok(segunda);
    await registrarEnvio(
      segunda,
      { tipo: "aceito", idMensagem: "wa-2" },
      depois(500),
    );
    assert.equal(await reservarSaida(depois(600)), null);
  });

  test("o que não chegou tenta de novo com espera; na terceira vez, falhou", async () => {
    await enfileirar("evento:1", "oi");
    let relogio = depois(100);
    for (const esperado of ["PENDENTE", "PENDENTE", "FALHOU"] as const) {
      const saida = await reservarSaida(relogio);
      assert.ok(saida, `tentativa que deve dar ${esperado}`);
      assert.equal(
        await registrarEnvio(saida, { tipo: "nao-chegou" }, relogio),
        esperado,
      );
      // Antes da espera, não sai de novo.
      assert.equal(
        await reservarSaida(new Date(relogio.getTime() + 1_000)),
        null,
      );
      relogio = new Date(relogio.getTime() + 120_000);
    }
    const final = await db.dukeSaida.findFirstOrThrow();
    assert.deepEqual(
      [final.situacao, final.erro, final.tentativas],
      ["FALHOU", "nao-chegou", 3],
    );
  });

  test("envio incerto nunca volta para a fila: é conferido, e só", async () => {
    await enfileirar("evento:1", "talvez tenha saído");
    await enfileirar("evento:2", "foi recusada", depois(10));

    const incerta = await reservarSaida(depois(100));
    assert.ok(incerta);
    assert.equal(
      await registrarEnvio(incerta, { tipo: "incerto" }, depois(200)),
      "INCERTO",
    );
    const recusada = await reservarSaida(depois(300));
    assert.ok(recusada);
    assert.equal(
      await registrarEnvio(recusada, { tipo: "recusado" }, depois(400)),
      "FALHOU",
    );
    // Nada volta a ficar pendente.
    assert.equal(await reservarSaida(depois(600_000)), null);

    // A conferência que não acha mantém incerto e espera um minuto.
    let paraConferir = await incertasParaConferir(depois(500));
    assert.deepEqual(
      paraConferir.map((s) => s.id),
      [incerta.id],
    );
    await registrarConferencia(incerta.id, null, depois(500));
    assert.deepEqual(await incertasParaConferir(depois(30_000)), []);
    paraConferir = await incertasParaConferir(depois(61_000));
    assert.equal(paraConferir.length, 1);

    // Achada no Evolution, o envio saiu.
    await registrarConferencia(
      incerta.id,
      { idMensagem: "wa-9" },
      depois(61_000),
    );
    const conferida = await db.dukeSaida.findUniqueOrThrow({
      where: { id: incerta.id },
    });
    assert.deepEqual(
      [conferida.situacao, conferida.idNoProvedor],
      ["ENVIADO", "wa-9"],
    );
    assert.deepEqual(await incertasParaConferir(depois(200_000)), []);
  });

  test("envio interrompido vira incerto; passada meia hora, ninguém mais confere", async () => {
    await enfileirar("evento:1", "o processo caiu no meio");
    const saida = await reservarSaida(depois(100));
    assert.ok(saida);
    assert.equal(await marcarInterrompidas(depois(200)), 0);
    assert.equal(
      await marcarInterrompidas(depois(100 + RESERVA_DO_ENVIO_MS)),
      1,
    );
    const linha = await db.dukeSaida.findFirstOrThrow();
    assert.deepEqual([linha.situacao, linha.erro], ["INCERTO", "interrompido"]);
    assert.equal((await incertasParaConferir(depois(120_000))).length, 1);
    assert.deepEqual(await incertasParaConferir(depois(31 * 60_000)), []);
  });

  test("sem aparelho pareado, o que estava para sair é descartado", async () => {
    await enfileirar("evento:1", "um");
    await enfileirar("evento:2", "dois", depois(10));
    await reservarSaida(depois(100));
    assert.equal(await descartarPendentes(canalId, "sem-aparelho"), 2);
    assert.equal(await reservarSaida(depois(600_000)), null);
    assert.deepEqual(
      (await db.dukeSaida.findMany()).map((s) => [s.situacao, s.erro]),
      [
        ["DESCARTADO", "sem-aparelho"],
        ["DESCARTADO", "sem-aparelho"],
      ],
    );
  });
});
