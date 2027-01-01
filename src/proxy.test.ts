import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { config } from "@/proxy";

/**
 * A LARGURA DA EXCEÇÃO NO PROXY.
 *
 * O matcher é um regex negativo: quem ele NÃO reconhece fica fora do login.
 * Este teste constrói o regex a partir do próprio `config.matcher` e checa a
 * classificação de um punhado de caminhos — se algum dia alguém alargar a
 * exceção de volta para o prefixo `api/assistente-privado` (em vez da rota
 * exata `api/assistente-privado/registros`), este teste quebra.
 */

const regexDoMatcher = new RegExp(`^${config.matcher[0]}$`);

/** `true` = passa pelo proxy, exige sessão. `false` = exceção, fica de fora. */
function exigeLogin(caminho: string): boolean {
  return regexDoMatcher.test(caminho);
}

describe("a exceção do assistente privado no proxy", () => {
  test("só a rota exata fica fora do login", () => {
    assert.equal(exigeLogin("/api/assistente-privado/registros"), false);
  });

  test("o prefixo sozinho, e vizinhos parecidos, continuam atrás do login", () => {
    assert.equal(exigeLogin("/api/assistente-privado"), true);
    assert.equal(exigeLogin("/api/assistente-privado-outra/x"), true);
    assert.equal(exigeLogin("/api/assistente-privadoX"), true);
    assert.equal(exigeLogin("/assistente-privado/registros"), true);
    assert.equal(exigeLogin("/assistente"), true);
    assert.equal(exigeLogin("/"), true);
    assert.equal(exigeLogin("/app"), true);
  });

  test("as outras exceções não mudaram", () => {
    assert.equal(exigeLogin("/api/compras/tick"), false);
    assert.equal(exigeLogin("/api/arquivos/1"), true);
  });
  test("Cardápio Web libera apenas callback e webhook exatos", () => {
    assert.equal(exigeLogin("/api/cardapioweb/webhook"), false);
    assert.equal(exigeLogin("/api/cardapioweb/callback"), false);
    for (const caminho of [
      "/api/cardapioweb",
      "/api/cardapioweb/webhook/admin",
      "/api/cardapioweb/webhook-vizinho",
      "/api/cardapioweb/callback/admin",
      "/configuracoes/integracoes/cardapioweb",
    ])
      assert.equal(exigeLogin(caminho), true);
  });
  test("Open Delivery libera só as rotas de máquina de uma conexão", () => {
    const conexao = "0b8f6f2e-7a35-4c1d-9b1f-2f4c6f0a9d11";
    for (const caminho of [
      `/api/opendelivery/${conexao}/v1/merchant`,
      `/api/opendelivery/${conexao}/v1/newEvent`,
      `/api/opendelivery/${conexao}/foto/cmabcdefghij0123456789xyz`,
    ])
      assert.equal(exigeLogin(caminho), false);
    for (const caminho of [
      "/api/opendelivery",
      `/api/opendelivery/${conexao}`,
      `/api/opendelivery/${conexao}/v1/merchant/admin`,
      `/api/opendelivery/${conexao}/v1/orders`,
      `/api/opendelivery/nao-e-uuid/v1/merchant`,
      `/api/opendelivery/${conexao}/foto/../../segredo`,
      "/configuracoes/integracoes/opendelivery",
    ])
      assert.equal(exigeLogin(caminho), true);
  });
  test("Saipos libera só o prefixo de máquina; operadores e vizinhos exigem sessão", () => {
    assert.equal(exigeLogin("/api/saipos/maquina/oauth/token"), false);
    assert.equal(
      exigeLogin("/api/saipos/maquina/v1/logistics/delivery"),
      false,
    );
    assert.equal(exigeLogin("/api/saipos/operacoes"), true);
    assert.equal(exigeLogin("/api/saipos/maquina-vizinha"), true);
    assert.equal(exigeLogin("/configuracoes/integracoes/saipos"), true);
  });
  test("recuperação é pública, mas conta e caminhos vizinhos exigem sessão", () => {
    for (const caminho of [
      "/login",
      "/recuperar-senha",
      "/redefinir-senha",
      "/sobre",
      "/privacidade",
      "/termos",
    ]) {
      assert.equal(exigeLogin(caminho), false);
    }
    for (const caminho of [
      "/conta",
      "/login-interno",
      "/recuperar-senha-admin",
      "/redefinir-senha-backup",
      "/privacidade-admin",
      "/sobre/dados",
      "/termos/admin",
    ]) {
      assert.equal(exigeLogin(caminho), true);
    }
  });
});

describe("as exceções das rotas internas do Duke no proxy", () => {
  test("só as rotas exatas ficam fora do login", () => {
    assert.equal(exigeLogin("/api/duke/conexao/importar"), false);
    assert.equal(exigeLogin("/api/duke/conexao/modelo"), false);
    assert.equal(exigeLogin("/api/duke/prova"), false);
    assert.equal(exigeLogin("/api/duke/canal"), false);
    assert.equal(
      exigeLogin("/api/duke/whatsapp/3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b"),
      false,
    );
  });

  test("vizinhos e o resto do Duke continuam atrás do login", () => {
    for (const caminho of [
      "/api/duke",
      "/api/duke/conexao",
      "/api/duke/conexao/importar/x",
      "/api/duke/conexao/importar-outra",
      "/api/duke/conexao/modelo/x",
      "/api/duke/conexao/modelos",
      "/api/duke/prova/x",
      "/api/duke/provas",
      "/api/duke/_costura/atender",
      "/api/duke/canal/x",
      "/api/duke/canais",
      "/api/duke/whatsapp",
      "/api/duke/whatsapp/nao-e-um-id",
      "/api/duke/whatsapp/3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b/x",
      "/api/duke/whatsapp",
      "/duke",
    ])
      assert.equal(exigeLogin(caminho), true);
  });
});
