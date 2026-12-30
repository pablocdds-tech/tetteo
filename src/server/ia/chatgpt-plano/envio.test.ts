import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";

import {
  ROTAS_INTERNAS,
  TRECHO_DE_IMPORTACAO,
  argumentosDoSsh,
  comandoRemoto,
  destinoDoEnvio,
  trechoRemoto,
  type RotaInterna,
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

describe("as rotas internas que o comando remoto sabe chamar", () => {
  it("são as quatro do Duke, e cada trecho fala só com a sua", () => {
    assert.deepEqual(ROTAS_INTERNAS, {
      importar: "/api/duke/conexao/importar",
      modelo: "/api/duke/conexao/modelo",
      prova: "/api/duke/prova",
      canal: "/api/duke/canal",
    });
    for (const rota of Object.keys(ROTAS_INTERNAS) as RotaInterna[]) {
      const trecho = trechoRemoto(rota);
      assert.doesNotThrow(() => new vm.Script(trecho));
      assert.ok(trecho.includes(`"${ROTAS_INTERNAS[rota]}"`));
      assert.ok(trecho.includes("http://127.0.0.1:"));
      assert.ok(trecho.includes("x-duke-importacao"));
      for (const outra of Object.values(ROTAS_INTERNAS)) {
        if (outra !== ROTAS_INTERNAS[rota]) {
          assert.equal(trecho.includes(`"${outra}"`), false);
        }
      }
    }
    assert.equal(trechoRemoto("importar"), TRECHO_DE_IMPORTACAO);
  });

  it("o comando e os argumentos do ssh levam o trecho da rota pedida", () => {
    const destino = {
      ssh: "root@203.0.113.7",
      filtroDoConteiner: "tetteo-app",
    };
    for (const rota of Object.keys(ROTAS_INTERNAS) as RotaInterna[]) {
      const comando = comandoRemoto("tetteo-app", rota);
      const base64 = /Buffer\.from\('([A-Za-z0-9+/=]+)','base64'\)/.exec(
        comando,
      );
      assert.ok(base64);
      assert.equal(
        Buffer.from(base64[1], "base64").toString("utf8"),
        trechoRemoto(rota),
      );
      assert.equal(argumentosDoSsh(destino, rota).at(-1), comando);
    }
    // Sem dizer a rota, continua sendo a importação.
    assert.equal(
      comandoRemoto("tetteo-app"),
      comandoRemoto("tetteo-app", "importar"),
    );
  });
});
