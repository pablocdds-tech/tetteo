import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  aberturaPadrao,
  aberturasDoNavegador,
  navegadorPedido,
} from "./navegador";

const ENDERECO = "https://auth.openai.com/api/accounts/authorize?a=1&b=2";

describe("a escolha do navegador do login", () => {
  it("sem a opção, vale o padrão do sistema", () => {
    assert.equal(navegadorPedido(undefined), null);
  });

  it("aceita chrome e edge, sem ligar para maiúsculas e espaços", () => {
    assert.equal(navegadorPedido("chrome"), "chrome");
    assert.equal(navegadorPedido(" Edge "), "edge");
  });

  it("recusa um nome que não conhece, em vez de abrir qualquer programa", () => {
    assert.throws(() => navegadorPedido("calc.exe"), /Navegador desconhecido/);
    assert.throws(() => navegadorPedido(""), /Navegador desconhecido/);
  });
});

describe("o navegador padrão do sistema", () => {
  it("no Windows, entrega o endereço inteiro ao sistema", () => {
    assert.deepEqual(aberturaPadrao("win32", ENDERECO), {
      comando: "rundll32",
      argumentos: ["url.dll,FileProtocolHandler", ENDERECO],
      exigeArquivo: false,
    });
  });

  it("no Mac e no Linux, usa o comando de abrir de cada um", () => {
    assert.equal(aberturaPadrao("darwin", ENDERECO).comando, "open");
    assert.equal(aberturaPadrao("linux", ENDERECO).comando, "xdg-open");
    assert.deepEqual(aberturaPadrao("linux", ENDERECO).argumentos, [ENDERECO]);
  });
});

describe("as tentativas para um navegador escolhido", () => {
  const ambiente = {
    ProgramFiles: "C:\\Program Files",
    "ProgramFiles(x86)": "C:\\Program Files (x86)",
    LOCALAPPDATA: "C:\\Users\\dono\\AppData\\Local",
  };

  it("no Windows, procura o Chrome nos três lugares de instalação, em ordem", () => {
    const tentativas = aberturasDoNavegador(
      "chrome",
      "win32",
      ambiente,
      ENDERECO,
    );
    assert.deepEqual(
      tentativas.map((t) => t.comando),
      [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Users\\dono\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe",
      ],
    );
    for (const tentativa of tentativas) {
      assert.equal(tentativa.exigeArquivo, true);
      // O endereço é o único argumento: nada dele vira opção do programa.
      assert.deepEqual(tentativa.argumentos, [ENDERECO]);
    }
  });

  it("no Windows, procura o Edge pelo nome do programa dele", () => {
    const [primeira] = aberturasDoNavegador(
      "edge",
      "win32",
      ambiente,
      ENDERECO,
    );
    assert.equal(
      primeira?.comando,
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    );
  });

  it("no Windows, ignora pasta que o ambiente não informa e não repete lugar", () => {
    const tentativas = aberturasDoNavegador(
      "chrome",
      "win32",
      {
        ProgramFiles: "C:\\Program Files",
        "ProgramFiles(x86)": "C:\\Program Files",
        LOCALAPPDATA: undefined,
      },
      ENDERECO,
    );
    assert.equal(tentativas.length, 1);
    assert.deepEqual(aberturasDoNavegador("chrome", "win32", {}, ENDERECO), []);
  });

  it("no Mac, pede o aplicativo pelo nome", () => {
    assert.deepEqual(aberturasDoNavegador("chrome", "darwin", {}, ENDERECO), [
      {
        comando: "open",
        argumentos: ["-a", "Google Chrome", ENDERECO],
        exigeArquivo: false,
      },
    ]);
  });

  it("no Linux, chama o programa pelo nome", () => {
    assert.deepEqual(aberturasDoNavegador("edge", "linux", {}, ENDERECO), [
      {
        comando: "microsoft-edge",
        argumentos: [ENDERECO],
        exigeArquivo: false,
      },
    ]);
  });
});
