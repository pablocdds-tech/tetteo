import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { contextoDeFundo } from "@/core/sessao/nucleo";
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

import { AVISOS } from "../avisos";
import { planoNoLimite } from "../schemas/historico";
import { ligarCanal } from "./canal";
import { conversaParaResponder, gravarTurno } from "./conversa";
import { historicoDoCanal, ultimaSaidaDoCanal } from "./historico";
import { importarCredencial } from "./importacao";
import { acessoAoDuke } from "./painel";

type Cenario = Awaited<ReturnType<typeof criarCenario>>;

const AGORA = new Date("2026-12-31T12:00:00.000Z");
const maisMinutos = (minutos: number) =>
  new Date(AGORA.getTime() + minutos * 60_000);

const SIGILO = "RESULTADO-BRUTO-QUE-NAO-VAI-PARA-A-TELA";

async function sessaoDe(usuarioId: string) {
  const sessao = await contextoDeFundo(usuarioId, null);
  assert.ok(sessao);
  return sessao;
}

/** Importa a credencial de teste: a pessoa vira a dona do Duke da organização. */
async function conectar(c: Cenario, usuario: { id: string; email: string }) {
  const importada = await importarCredencial(
    { usuarioEmail: usuario.email, registro: registroDeTeste() },
    { jwks: async () => jwksDeTeste },
  );
  assert.equal(importada.ok, true);
  const conexao = await conexaoDoDono(usuario.id);
  assert.ok(conexao);
  assert.equal(conexao.organizacaoId, c.org.id);
  return conexao;
}

async function comNumero(c: Cenario, instancia: string) {
  const conexao = await conectar(c, c.diretor);
  const ligacao = await ligarCanal({ conexao, instancia, env: {} });
  assert.ok(ligacao.ok);
  return ligacao.canal;
}

/** Uma conversa nova, com uma pergunta, uma consulta e a fala do Duke. */
async function conversar(
  canalId: string,
  quando: Date,
  fala: { tipo: "TEXTO" | "AVISO"; texto: string },
) {
  const { conversa } = await conversaParaResponder({
    canalId,
    agora: quando,
    recomecar: true,
  });
  await gravarTurno({
    conversaId: conversa.id,
    agora: quando,
    itensNovos: [],
    mensagens: [
      { direcao: "ENTRADA", tipo: "TEXTO", texto: "quanto vendeu hoje?" },
      {
        direcao: "INTERNA",
        tipo: "FERRAMENTA",
        ferramenta: "movimento_de_hoje",
        entrada: "{}",
        resultado: SIGILO,
        ok: true,
        duracaoMs: 40,
      },
      {
        direcao: "SAIDA",
        tipo: fala.tipo,
        texto: fala.texto,
        duracaoMs: 900,
        modelo: fala.tipo === "TEXTO" ? "modelo-de-teste" : undefined,
        tokensDeEntrada: fala.tipo === "TEXTO" ? 1700 : 0,
        tokensDeSaida: fala.tipo === "TEXTO" ? 20 : 0,
      },
    ],
  });
  return conversa.id;
}

let c: Cenario;

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
});

after(async () => {
  await db.$disconnect();
});

describe("quem abre o painel do Duke", () => {
  test("o dono abre, e recebe a conexão dele", async () => {
    const conexao = await conectar(c, c.diretor);
    const acesso = await acessoAoDuke(await sessaoDe(c.diretor.id));
    assert.equal(acesso.tipo, "dono");
    assert.ok(acesso.tipo === "dono");
    assert.equal(acesso.conexao.id, conexao.id);
    // Nenhum token, nem cifrado, vem junto.
    assert.deepEqual(
      Object.keys(acesso.conexao).filter((campo) =>
        /token|cifrado/i.test(campo),
      ),
      [],
    );
  });

  test("outro diretor, com todas as permissões, não recebe nada do Duke", async () => {
    await conectar(c, c.diretor);
    const acesso = await acessoAoDuke(await sessaoDe(c.outroDiretor.id));
    assert.deepEqual(acesso, { tipo: "de-outra-pessoa" });
  });

  test("quem não tem a permissão não fica sabendo nem se o Duke existe", async () => {
    const sessaoDoCaixa = await sessaoDe(c.caixa.id);
    assert.deepEqual(await acessoAoDuke(sessaoDoCaixa), {
      tipo: "sem-permissao",
    });
    await conectar(c, c.diretor);
    assert.deepEqual(await acessoAoDuke(sessaoDoCaixa), {
      tipo: "sem-permissao",
    });
  });

  test("organização sem Duke: quem pode ser o dono vê como conectar", async () => {
    assert.deepEqual(await acessoAoDuke(await sessaoDe(c.diretor.id)), {
      tipo: "sem-duke",
    });
  });

  test("o diretor de outra organização não enxerga o Duke desta", async () => {
    await conectar(c, c.diretor);
    const outra = await criarCenario();
    assert.deepEqual(await acessoAoDuke(await sessaoDe(outra.diretor.id)), {
      tipo: "sem-duke",
    });
  });
});

describe("o histórico do Duke", () => {
  test("traz as conversas do canal, da mais recente para a mais antiga", async () => {
    const canal = await comNumero(c, "sv-historico-a");
    const primeira = await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    const segunda = await conversar(canal.id, maisMinutos(10), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 200,00.",
    });

    const { conversas, haMais } = await historicoDoCanal(canal.id);
    assert.equal(haMais, false);
    assert.deepEqual(
      conversas.map((x) => x.id),
      [segunda, primeira],
    );
    assert.deepEqual(
      conversas[0].mensagens.map((m) => [m.ordem, m.direcao, m.tipo]),
      [
        [1, "ENTRADA", "TEXTO"],
        [2, "INTERNA", "FERRAMENTA"],
        [3, "SAIDA", "TEXTO"],
      ],
    );
    // A primeira foi encerrada quando a segunda começou.
    assert.equal(conversas[1].motivoDoEncerramento, "PEDIDO");
    assert.equal(conversas[0].encerradaEm, null);
  });

  test("o resultado bruto das consultas não sai do banco", async () => {
    const canal = await comNumero(c, "sv-historico-b");
    await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    const historico = await historicoDoCanal(canal.id);
    const consulta = historico.conversas[0].mensagens[1];
    assert.equal(consulta.ferramenta, "movimento_de_hoje");
    assert.equal(consulta.ok, true);
    assert.ok(!("resultado" in consulta));
    assert.ok(!JSON.stringify(historico).includes(SIGILO));
  });

  test("pagina pelas conversas mais antigas", async () => {
    const canal = await comNumero(c, "sv-historico-c");
    const ids: string[] = [];
    for (const minutos of [0, 10, 20]) {
      ids.push(
        await conversar(canal.id, maisMinutos(minutos), {
          tipo: "TEXTO",
          texto: "ok",
        }),
      );
    }
    const primeiraPagina = await historicoDoCanal(canal.id, { limite: 2 });
    assert.equal(primeiraPagina.haMais, true);
    assert.deepEqual(
      primeiraPagina.conversas.map((x) => x.id),
      [ids[2], ids[1]],
    );
    const segundaPagina = await historicoDoCanal(canal.id, {
      limite: 2,
      antesDe: primeiraPagina.conversas[1].ultimaMensagemEm,
    });
    assert.equal(segundaPagina.haMais, false);
    assert.deepEqual(
      segundaPagina.conversas.map((x) => x.id),
      [ids[0]],
    );
  });

  test("um canal nunca mostra a conversa de outro", async () => {
    const canal = await comNumero(c, "sv-historico-d");
    await conversar(canal.id, maisMinutos(0), { tipo: "TEXTO", texto: "A" });

    const outra = await criarCenario();
    const conexaoDaOutra = await conectar(outra, outra.diretor);
    const ligacao = await ligarCanal({
      conexao: conexaoDaOutra,
      instancia: "sv-historico-de-outra",
      env: {},
    });
    assert.ok(ligacao.ok);
    await conversar(ligacao.canal.id, maisMinutos(5), {
      tipo: "TEXTO",
      texto: "CONVERSA-DA-OUTRA-ORGANIZACAO",
    });

    const historico = await historicoDoCanal(canal.id);
    assert.equal(historico.conversas.length, 1);
    assert.ok(
      !JSON.stringify(historico).includes("CONVERSA-DA-OUTRA-ORGANIZACAO"),
    );
    assert.equal((await ultimaSaidaDoCanal(canal.id))?.texto, "A");
  });

  test("canal sem conversa: lista vazia e nenhuma última fala", async () => {
    const canal = await comNumero(c, "sv-historico-e");
    assert.deepEqual(await historicoDoCanal(canal.id), {
      conversas: [],
      haMais: false,
    });
    assert.equal(await ultimaSaidaDoCanal(canal.id), null);
  });
});

describe("o aviso de limite do plano na tela", () => {
  test("aparece quando a última fala foi o aviso, e some na resposta seguinte", async () => {
    const canal = await comNumero(c, "sv-limite");
    await conversar(canal.id, maisMinutos(0), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 100,00.",
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), false);

    await conversar(canal.id, maisMinutos(10), {
      tipo: "AVISO",
      texto: AVISOS.limiteDoPlano,
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), true);

    await conversar(canal.id, maisMinutos(20), {
      tipo: "TEXTO",
      texto: "Vendeu R$ 300,00.",
    });
    assert.equal(planoNoLimite(await ultimaSaidaDoCanal(canal.id)), false);
  });
});
