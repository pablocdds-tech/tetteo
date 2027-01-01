import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aplicarSecao } from "./conteudo";
import { conteudoInicial } from "./inicial";
import { quemMede, rastreamentoValido } from "./rastreamento";

const salvar = (campos: Record<string, string>) =>
  aplicarSecao(
    conteudoInicial("Casa Fictícia", "Matriz"),
    "rastreamento",
    campos,
  );

describe("rastreamento", () => {
  it("aceita os códigos certos, mesmo colados com espaço ou minúsculas", () => {
    const r = salvar({
      pixel: " 123456789012345 ",
      ga4: "g-abc123def4",
      gtm: "GTM-ABC1234",
    });
    assert.ok(r.ok);
    assert.deepEqual(r.cfg.rastreamento, {
      pixel: "123456789012345",
      ga4: "G-ABC123DEF4",
      gtm: "GTM-ABC1234",
    });
  });
  it("recusa script colado e código de outro lugar", () => {
    const ruins: Record<string, string>[] = [
      { pixel: "<script>alert(1)</script>" },
      { ga4: "UA-12345-6" },
      { gtm: "GTM-ABC');alert(1)//" },
    ];
    for (const campos of ruins) assert.equal(salvar(campos).ok, false);
  });
  it("sem conta, não há o que perguntar ao cliente", () => {
    assert.equal(rastreamentoValido(undefined), null);
    assert.equal(rastreamentoValido({}), null);
    assert.equal(rastreamentoValido({ gtm: "GTM-');x(" }), null);
    assert.equal(quemMede({ pixel: "1", gtm: "2" }), "Facebook e Google");
  });
});
