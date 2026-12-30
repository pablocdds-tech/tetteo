import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";
import {
  conexaoDoDono,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";

import {
  canalComSegredo,
  canalDoDono,
  canalPorId,
  contasParticularesDoDono,
  definirUnidadePadrao,
  ligarCanal,
  marcarAviso,
  marcarWebhookVisto,
  pausarCanal,
} from "./canal";
import { importarCredencial } from "./importacao";
import {
  aparelhoPareado,
  gerarCodigoDePareamento,
  haCodigoPendente,
  revogarPareamento,
  tentarParear,
} from "./pareamento";

const AGORA = new Date("2026-11-04T18:00:00Z");
const INSTANCIA = "sv-instancia-do-duke";
const TELEFONE = "5511912345678";
const CONTATO = `${TELEFONE}@s.whatsapp.net`;

let c: Awaited<ReturnType<typeof criarCenario>>;
let conexao: ConexaoDoDuke;

/** Uma conta de Atendimentos ligada a uma instância do Evolution. */
async function contaDeAtendimento(d: {
  nome: string;
  instancia: string;
  privadaDe?: string | null;
  equipeResponde?: boolean;
  iaLigada?: boolean;
}) {
  const id = randomUUID();
  const escopo = {
    organizationId: c.org.id,
    storeId: c.centro.id,
    accountId: id,
  };
  await db.avChannelAccount.create({
    data: {
      id,
      organizationId: c.org.id,
      storeId: c.centro.id,
      name: d.nome,
      mode: "EVOLUTION",
      active: d.iaLigada ?? false,
      teamRepliesEnabled: d.equipeResponde ?? false,
      privateToUserId: d.privadaDe ?? null,
    },
  });
  await db.avChannelConnection.create({
    data: {
      ...escopo,
      settings: { url: "http://evolution.invalid", instance: d.instancia },
      bindingKey: `fixture:${id}`,
      encryptedCredentials: "fixture",
    },
  });
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  const importada = await importarCredencial(
    { usuarioEmail: c.diretor.email, registro: registroDeTeste() },
    { jwks: async () => jwksDeTeste },
  );
  assert.equal(importada.ok, true);
  const achada = await conexaoDoDono(c.diretor.id);
  assert.ok(achada);
  conexao = achada;
});

after(async () => {
  await db.$disconnect();
});

async function ligado() {
  const ligacao = await ligarCanal({ conexao, instancia: INSTANCIA, env: {} });
  assert.ok(ligacao.ok);
  return ligacao;
}

describe("ligar o Duke a um número de WhatsApp", () => {
  test("cria o canal do dono e devolve um segredo novo, guardado cifrado", async () => {
    const ligacao = await ligado();
    assert.equal(ligacao.criado, true);
    assert.match(ligacao.segredo, /^[0-9a-f]{64}$/);
    assert.equal(ligacao.canal.instancia, INSTANCIA);
    assert.equal(ligacao.canal.usuarioId, c.diretor.id);
    assert.equal(ligacao.canal.pausado, false);

    const guardado = await canalComSegredo(ligacao.canal.id);
    assert.equal(guardado?.segredo, ligacao.segredo);
    assert.deepEqual(await canalDoDono(c.diretor.id), ligacao.canal);
    assert.deepEqual(await canalPorId(ligacao.canal.id), ligacao.canal);
    assert.equal(await canalDoDono(c.outroDiretor.id), null);

    // O segredo não fica legível no banco nem entra na auditoria.
    const linha = await db.dukeCanalWhatsapp.findUniqueOrThrow({
      where: { id: ligacao.canal.id },
    });
    assert.equal(
      linha.segredoDoWebhookCifrado.includes(ligacao.segredo),
      false,
    );
    const auditoria = await db.auditoria.findMany({
      where: { entidade: "DukeCanalWhatsapp" },
    });
    assert.equal(auditoria.length, 1);
    assert.equal(JSON.stringify(auditoria).includes(ligacao.segredo), false);
  });

  test("ligar de novo mantém o canal e troca o segredo", async () => {
    const primeira = await ligado();
    const segunda = await ligarCanal({
      conexao,
      instancia: "sv-outra-instancia",
      env: {},
    });
    assert.ok(segunda.ok);
    assert.equal(segunda.criado, false);
    assert.equal(segunda.canal.id, primeira.canal.id);
    assert.equal(segunda.canal.instancia, "sv-outra-instancia");
    assert.notEqual(segunda.segredo, primeira.segredo);
    assert.equal(await db.dukeCanalWhatsapp.count(), 1);
  });

  test("recusa nome inválido e instância de outra parte do Tetteo", async () => {
    for (const instancia of ["", "com espaço", "a/b", "x".repeat(101)]) {
      const r = await ligarCanal({ conexao, instancia, env: {} });
      assert.equal(r.ok === false && r.status, 400, instancia);
    }
    for (const env of [
      { EVOLUTION_INSTANCIA: INSTANCIA },
      { COMPRAS_EVOLUTION_INSTANCIA: INSTANCIA },
    ]) {
      const r = await ligarCanal({ conexao, instancia: INSTANCIA, env });
      assert.equal(r.ok === false && r.status, 409);
    }
    assert.equal(await db.dukeCanalWhatsapp.count(), 0);
  });

  test("recusa a instância que ainda atende em Atendimentos, e diz qual conta", async () => {
    await contaDeAtendimento({
      nome: "Conta Fictícia",
      instancia: INSTANCIA,
      privadaDe: c.diretor.id,
      equipeResponde: true,
    });
    const recusada = await ligarCanal({
      conexao,
      instancia: INSTANCIA,
      env: {},
    });
    assert.equal(recusada.ok === false && recusada.status, 409);
    assert.match(
      recusada.ok === false ? recusada.erro : "",
      /ainda atende na conta "Conta Fictícia" de Atendimentos/,
    );
    assert.equal(await db.dukeCanalWhatsapp.count(), 0);

    // Com a conta desligada, a mesma instância pode virar o número do Duke.
    await db.avChannelAccount.updateMany({
      data: { teamRepliesEnabled: false, active: false },
    });
    assert.equal(
      (await ligarCanal({ conexao, instancia: INSTANCIA, env: {} })).ok,
      true,
    );
  });

  test("recusa a instância com a IA do atendimento ligada ou de outra pessoa", async () => {
    await contaDeAtendimento({
      nome: "Com IA",
      instancia: "sv-com-ia",
      iaLigada: true,
    });
    await contaDeAtendimento({
      nome: "De outro diretor",
      instancia: "sv-de-outro",
      privadaDe: c.outroDiretor.id,
    });
    for (const instancia of ["sv-com-ia", "sv-de-outro"]) {
      const r = await ligarCanal({ conexao, instancia, env: {} });
      assert.equal(r.ok === false && r.status, 409, instancia);
    }
  });

  test("mostra ao dono só as contas particulares dele", async () => {
    await contaDeAtendimento({
      nome: "Minha",
      instancia: "sv-minha",
      privadaDe: c.diretor.id,
      equipeResponde: true,
    });
    await contaDeAtendimento({ nome: "Da equipe", instancia: "sv-equipe" });
    await contaDeAtendimento({
      nome: "De outro diretor",
      instancia: "sv-de-outro",
      privadaDe: c.outroDiretor.id,
    });
    assert.deepEqual(await contasParticularesDoDono(c.org.id, c.diretor.id), [
      { nome: "Minha", instancia: "sv-minha", atendendo: true },
    ]);
  });
});

describe("o estado do canal", () => {
  test("pausar e retomar ficam na auditoria; unidade, webhook e avisos são gravados", async () => {
    const { canal } = await ligado();

    await pausarCanal(canal, true);
    assert.equal((await canalPorId(canal.id))?.pausado, true);
    // Pedir o que já está não grava nem audita de novo.
    await pausarCanal({ ...canal, pausado: true }, true);
    await pausarCanal({ ...canal, pausado: true }, false);
    assert.equal((await canalPorId(canal.id))?.pausado, false);
    assert.equal(
      await db.auditoria.count({
        where: { entidade: "DukeCanalWhatsapp", acao: "ALTEROU" },
      }),
      2,
    );

    await definirUnidadePadrao(canal.id, c.centro.id);
    await marcarWebhookVisto(canal.id, AGORA);
    await marcarAviso(canal.id, "quedaAvisadaEm", AGORA);
    await marcarAviso(canal.id, "tetoAvisadoEm", AGORA);
    const depois = await canalPorId(canal.id);
    assert.equal(depois?.unidadePadraoId, c.centro.id);
    assert.deepEqual(depois?.webhookVistoEm, AGORA);
    assert.deepEqual(depois?.quedaAvisadaEm, AGORA);
    assert.deepEqual(depois?.tetoAvisadoEm, AGORA);

    await marcarAviso(canal.id, "quedaAvisadaEm", null);
    assert.equal((await canalPorId(canal.id))?.quedaAvisadaEm, null);
  });
});

describe("o pareamento do aparelho", () => {
  const depois = (ms: number) => new Date(AGORA.getTime() + ms);

  test("o código certo, dentro da validade, liga o aparelho — uma vez só", async () => {
    const { canal } = await ligado();
    assert.equal(await aparelhoPareado(canal.id), null);
    assert.equal(await haCodigoPendente(canal.id, AGORA), false);

    const { codigo, validoAte } = await gerarCodigoDePareamento(
      canal.id,
      AGORA,
    );
    assert.match(codigo, /^\d{6}$/);
    assert.deepEqual(validoAte, depois(600_000));
    assert.equal(await haCodigoPendente(canal.id, AGORA), true);

    // No banco fica só a assinatura: o código não aparece em lugar nenhum.
    const linhas = await db.dukePareamento.findMany();
    assert.equal(JSON.stringify(linhas).includes(codigo), false);

    const tentativa = {
      canalId: canal.id,
      telefone: TELEFONE,
      contato: CONTATO,
    };
    assert.equal(
      await tentarParear({ ...tentativa, codigo, agora: depois(60_000) }),
      "pareado",
    );
    assert.deepEqual(await aparelhoPareado(canal.id), {
      telefone: TELEFONE,
      contato: CONTATO,
    });
    // Uso único: o mesmo código não serve de novo, nem para outro aparelho.
    assert.equal(
      await tentarParear({
        ...tentativa,
        telefone: "5511988887777",
        codigo,
        agora: depois(120_000),
      }),
      "sem-codigo",
    );
    assert.equal(await haCodigoPendente(canal.id, depois(120_000)), false);
  });

  test("código errado conta tentativa; na quinta, o código morre", async () => {
    const { canal } = await ligado();
    const { codigo } = await gerarCodigoDePareamento(
      canal.id,
      AGORA,
      () => 123_456,
    );
    assert.equal(codigo, "123456");
    const tentar = (palpite: string) =>
      tentarParear({
        canalId: canal.id,
        codigo: palpite,
        telefone: TELEFONE,
        contato: CONTATO,
        agora: AGORA,
      });

    for (let i = 0; i < 5; i++) assert.equal(await tentar("000000"), "errado");
    // Depois de cinco erros, nem o código certo vale mais.
    assert.equal(await tentar("123456"), "sem-codigo");
    assert.equal(await aparelhoPareado(canal.id), null);
  });

  test("código vencido não liga ninguém", async () => {
    const { canal } = await ligado();
    const { codigo } = await gerarCodigoDePareamento(canal.id, AGORA);
    assert.equal(
      await tentarParear({
        canalId: canal.id,
        codigo,
        telefone: TELEFONE,
        contato: CONTATO,
        agora: depois(600_001),
      }),
      "sem-codigo",
    );
    assert.equal(await haCodigoPendente(canal.id, depois(600_001)), false);
  });

  test("parear de novo revoga o aparelho anterior só quando o novo confirma", async () => {
    const { canal } = await ligado();
    const primeiro = await gerarCodigoDePareamento(canal.id, AGORA);
    await tentarParear({
      canalId: canal.id,
      codigo: primeiro.codigo,
      telefone: TELEFONE,
      contato: CONTATO,
      agora: AGORA,
    });

    // Pedir código novo ainda não tira o aparelho atual.
    const segundo = await gerarCodigoDePareamento(canal.id, depois(1_000));
    assert.equal((await aparelhoPareado(canal.id))?.telefone, TELEFONE);
    // E o código anterior ao novo deixa de existir.
    assert.equal(
      await db.dukePareamento.count({ where: { confirmadoEm: null } }),
      1,
    );

    await tentarParear({
      canalId: canal.id,
      codigo: segundo.codigo,
      telefone: "5511988887777",
      contato: "5511988887777@s.whatsapp.net",
      agora: depois(2_000),
    });
    assert.equal((await aparelhoPareado(canal.id))?.telefone, "5511988887777");
    assert.equal(
      await db.dukePareamento.count({
        where: { revogadoEm: null, confirmadoEm: { not: null } },
      }),
      1,
    );

    assert.equal(await revogarPareamento(canal.id, depois(3_000)), 1);
    assert.equal(await aparelhoPareado(canal.id), null);
  });

  test("o código de um canal não serve em outro", async () => {
    const { canal } = await ligado();
    const { codigo } = await gerarCodigoDePareamento(canal.id, AGORA);
    assert.equal(
      await tentarParear({
        canalId: randomUUID(),
        codigo,
        telefone: TELEFONE,
        contato: CONTATO,
        agora: AGORA,
      }),
      "sem-codigo",
    );
  });
});
