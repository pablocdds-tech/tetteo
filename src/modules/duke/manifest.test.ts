import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { manifestoDuke } from "./manifest";
import { PERMISSAO_DUKE } from "./permissoes";

describe("o manifesto do Duke", () => {
  it("só aparece para quem tem a permissão do Duke", () => {
    assert.equal(manifestoDuke.permissaoParaVer, PERMISSAO_DUKE);
    assert.deepEqual(
      manifestoDuke.permissoes.map((p) => p.chave),
      [PERMISSAO_DUKE],
    );
  });

  it("é dono de /duke e nenhum destino sai de lá", () => {
    assert.equal(manifestoDuke.rota, "/duke");
    for (const destino of manifestoDuke.navegacao) {
      assert.ok(
        destino.rota === "/duke" || destino.rota.startsWith("/duke/"),
        destino.rota,
      );
      // Nenhum destino pede outra permissão: quem decide é a porta da tela.
      assert.equal(destino.permissao, undefined);
    }
  });
});
