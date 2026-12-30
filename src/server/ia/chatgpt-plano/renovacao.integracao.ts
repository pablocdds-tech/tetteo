import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { decifrar } from "./cofre";
import { gravarImportacao } from "./conexao";
import { criarCenario, limparBanco } from "./integracao/cenario";
import { registroDeTeste } from "./integracao/chaves-de-teste";
import {
  ConexaoPrecisaEntrar,
  OpenAiIndisponivel,
  SemConexao,
  manterSessaoViva,
  tokenDeAcesso,
} from "./renovacao";
import { ErroDeTokens, type RespostaDeTokens } from "./tokens";

const AGORA = new Date("2026-12-30T12:00:00.000Z");
const agora = () => AGORA;
const emMinutos = (minutos: number) =>
  new Date(AGORA.getTime() + minutos * 60_000);

let c: Awaited<ReturnType<typeof criarCenario>>;
let conexaoId: string;
let original: ReturnType<typeof registroDeTeste>;

/** Um renovador de mentira: conta as chamadas e devolve tokens novos. */
function renovador(espera = 0) {
  const chamadas: { clientId: string; refreshToken: string }[] = [];
  const renovar = async (d: { clientId: string; refreshToken: string }) => {
    chamadas.push(d);
    if (espera) await new Promise((r) => setTimeout(r, espera));
    const n = chamadas.length;
    return {
      accessToken: `acesso-novo-${n}-${"x".repeat(30)}`,
      refreshToken: `renovacao-nova-${n}-${"y".repeat(30)}`,
      idToken: null,
      expiraEmSegundos: 3600,
      escopos: [],
      renovarAPartirDe: emMinutos(50),
    } satisfies RespostaDeTokens;
  };
  return { renovar, chamadas };
}

async function ajustar(dados: {
  expiraEm?: Date;
  renovarAPartirDe?: Date | null;
  renovadoEm?: Date | null;
}) {
  await db.dukeConexaoChatgpt.update({ where: { id: conexaoId }, data: dados });
}

const linha = () =>
  db.dukeConexaoChatgpt.findUniqueOrThrow({ where: { id: conexaoId } });

function escopo() {
  return { organizacaoId: c.org.id, usuarioId: c.diretor.id, conexaoId };
}

beforeEach(async () => {
  await limparBanco();
  c = await criarCenario();
  original = registroDeTeste();
  const r = await gravarImportacao({
    organizacaoId: c.org.id,
    usuarioId: c.diretor.id,
    registro: original,
    identidade: { sujeito: "sujeito-de-teste", email: "dono@exemplo.test" },
  });
  conexaoId = r.id;
});

after(async () => {
  await db.$disconnect();
});

describe("o token de acesso", () => {
  test("ainda válido: devolve o guardado, sem falar com a OpenAI", async () => {
    await ajustar({ expiraEm: emMinutos(40) });
    const r = renovador();
    assert.equal(
      await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      original.access_token,
    );
    assert.equal(r.chamadas.length, 0);
  });

  test("a menos de 10 minutos de vencer: renova e grava tudo junto", async () => {
    await ajustar({ expiraEm: emMinutos(5), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    const token = await tokenDeAcesso(
      conexaoId,
      {},
      { agora, renovar: r.renovar },
    );
    assert.match(token, /^acesso-novo-1-/);
    assert.equal(r.chamadas.length, 1);
    assert.equal(r.chamadas[0].clientId, "oaiapp_teste");
    assert.equal(r.chamadas[0].refreshToken, original.refresh_token);

    const l = await linha();
    assert.equal(decifrar(escopo(), l.accessTokenCifrado), token);
    assert.match(
      decifrar(escopo(), l.refreshTokenCifrado),
      /^renovacao-nova-1-/,
    );
    assert.equal(l.expiraEm.getTime(), emMinutos(60).getTime());
    assert.equal(l.renovarAPartirDe?.getTime(), emMinutos(50).getTime());
    assert.equal(l.renovadoEm?.getTime(), AGORA.getTime());
    // Renovação sem `scope` na resposta mantém os escopos que já havia.
    assert.ok(l.escopos.includes("chatgpt.tokens.use.direct"));
    // Sem ID token novo, o antigo fica.
    assert.equal(decifrar(escopo(), l.idTokenCifrado!), original.id_token);
  });

  test("respeita earliest_refresh_at enquanto o acesso ainda vale", async () => {
    await ajustar({ expiraEm: emMinutos(5), renovarAPartirDe: emMinutos(3) });
    const r = renovador();
    assert.equal(
      await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      original.access_token,
    );
    assert.equal(
      await tokenDeAcesso(
        conexaoId,
        { forcar: true },
        { agora, renovar: r.renovar },
      ),
      original.access_token,
    );
    assert.equal(r.chamadas.length, 0);
  });

  test("vencido renova mesmo antes de earliest_refresh_at", async () => {
    await ajustar({ expiraEm: emMinutos(-1), renovarAPartirDe: emMinutos(3) });
    const r = renovador();
    await tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar });
    assert.equal(r.chamadas.length, 1);
  });

  test("forçado, renova mesmo com o acesso em dia", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    const token = await tokenDeAcesso(
      conexaoId,
      { forcar: true },
      { agora, renovar: r.renovar },
    );
    assert.match(token, /^acesso-novo-1-/);
    assert.equal(r.chamadas.length, 1);
  });

  test("dois pedidos ao mesmo tempo fazem UMA renovação", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const r = renovador(150);
    const [a, b] = await Promise.all([
      tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
      tokenDeAcesso(conexaoId, {}, { agora, renovar: r.renovar }),
    ]);
    assert.equal(r.chamadas.length, 1);
    assert.equal(a, b);
  });

  test("erro definitivo marca 'precisa entrar' e não tenta de novo", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    let chamadas = 0;
    const renovar = async (): Promise<RespostaDeTokens> => {
      chamadas++;
      throw new ErroDeTokens("refresh_token_reused", true);
    };
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      ConexaoPrecisaEntrar,
    );
    const l = await linha();
    assert.equal(l.situacao, "PRECISA_ENTRAR");
    assert.equal(l.ultimoErro, "refresh_token_reused");
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      ConexaoPrecisaEntrar,
    );
    assert.equal(chamadas, 1);
  });

  test("erro passageiro mantém a credencial e a situação", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const renovar = async (): Promise<RespostaDeTokens> => {
      throw new ErroDeTokens("http_503", false);
    };
    await assert.rejects(
      tokenDeAcesso(conexaoId, {}, { agora, renovar }),
      OpenAiIndisponivel,
    );
    const l = await linha();
    assert.equal(l.situacao, "ATIVA");
    assert.equal(
      decifrar(escopo(), l.refreshTokenCifrado),
      original.refresh_token,
    );
  });

  test("conexão que não existe", async () => {
    await assert.rejects(
      tokenDeAcesso("nao-existe", {}, { agora, renovar: renovador().renovar }),
      SemConexao,
    );
  });
});

describe("manter a sessão viva", () => {
  test("recém-importada (nunca renovada pelo servidor): renova", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(-5) });
    const r = renovador();
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "renovada" },
    ]);
    assert.equal(r.chamadas.length, 1);
  });

  test("renovada há 1 hora: em dia; há 25 horas: renova", async () => {
    const r = renovador();
    await ajustar({
      expiraEm: emMinutos(40),
      renovarAPartirDe: emMinutos(-5),
      renovadoEm: emMinutos(-60),
    });
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "em-dia" },
    ]);
    await ajustar({ renovadoEm: emMinutos(-25 * 60) });
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "renovada" },
    ]);
    assert.equal(r.chamadas.length, 1);
  });

  test("antes de earliest_refresh_at não insiste", async () => {
    await ajustar({ expiraEm: emMinutos(40), renovarAPartirDe: emMinutos(20) });
    const r = renovador();
    assert.deepEqual(await manterSessaoViva({ agora, renovar: r.renovar }), [
      { conexaoId, resultado: "em-dia" },
    ]);
    assert.equal(r.chamadas.length, 0);
  });

  test("conexão que precisa entrar fica de fora; erro definitivo é relatado", async () => {
    await ajustar({ expiraEm: emMinutos(-1) });
    const renovar = async (): Promise<RespostaDeTokens> => {
      throw new ErroDeTokens("invalid_grant", true);
    };
    assert.deepEqual(await manterSessaoViva({ agora, renovar }), [
      { conexaoId, resultado: "precisa-entrar" },
    ]);
    assert.deepEqual(await manterSessaoViva({ agora, renovar }), []);
  });
});
