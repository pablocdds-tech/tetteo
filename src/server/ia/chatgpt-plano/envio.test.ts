import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";

import {
  TRECHO_DE_IMPORTACAO,
  argumentosDoSsh,
  comandoRemoto,
  destinoDoEnvio,
} from "./envio";

describe("o trecho que roda dentro do contêiner", () => {
  it("é JavaScript válido e fala só com a própria aplicação", () => {
    assert.doesNotThrow(() => new vm.Script(TRECHO_DE_IMPORTACAO));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("http://127.0.0.1:"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("/api/duke/conexao/importar"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("tetteo-duke-importacao"));
    assert.ok(TRECHO_DE_IMPORTACAO.includes("x-duke-importacao"));
  });
});

describe("o comando remoto", () => {
  it("leva o trecho em base64, sem aspas que o shell possa quebrar", () => {
    const comando = comandoRemoto("tetteo-app");
    assert.ok(comando.includes("--filter name=tetteo-app"));
    assert.ok(comando.includes('docker exec -i "$c" node -e'));
    const base64 = /Buffer\.from\('([A-Za-z0-9+/=]+)','base64'\)/.exec(comando);
    assert.ok(base64);
    assert.equal(
      Buffer.from(base64[1], "base64").toString("utf8"),
      TRECHO_DE_IMPORTACAO,
    );
  });

  it("recusa filtro que não seja nome simples", () => {
    for (const ruim of ["", "a b", "x;reboot", "$(id)", "a'b", 'a"b', "a|b"]) {
      assert.throws(() => comandoRemoto(ruim), /filtro/);
    }
  });
});

describe("o destino do envio", () => {
  it("aceita usuário@servidor, chave e filtro; recusa o resto", () => {
    const bom = {
      ssh: "root@203.0.113.7",
      chave: "C:/Users/dono/.ssh/chave",
      filtroDoConteiner: "tetteo-app",
    };
    assert.equal(destinoDoEnvio.safeParse(bom).success, true);
    assert.equal(
      destinoDoEnvio.safeParse({ ...bom, chave: undefined }).success,
      true,
    );
    for (const ruim of [
      { ...bom, ssh: "root@servidor; reboot" },
      { ...bom, ssh: "sem-arroba" },
      { ...bom, filtroDoConteiner: "a b" },
      { ...bom, sobrando: 1 },
    ]) {
      assert.equal(destinoDoEnvio.safeParse(ruim).success, false);
    }
  });

  it("monta os argumentos do ssh na ordem certa", () => {
    const argumentos = argumentosDoSsh({
      ssh: "root@203.0.113.7",
      chave: "C:/Users/dono/.ssh/chave",
      filtroDoConteiner: "tetteo-app",
    });
    assert.deepEqual(argumentos.slice(0, 5), [
      "-o",
      "BatchMode=yes",
      "-i",
      "C:/Users/dono/.ssh/chave",
      "root@203.0.113.7",
    ]);
    assert.equal(argumentos[5], comandoRemoto("tetteo-app"));
    assert.equal(argumentos.length, 6);
    assert.deepEqual(
      argumentosDoSsh({
        ssh: "root@203.0.113.7",
        filtroDoConteiner: "tetteo-app",
      }).slice(0, 3),
      ["-o", "BatchMode=yes", "root@203.0.113.7"],
    );
  });
});
