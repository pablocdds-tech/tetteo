import path from "node:path";

/**
 * ONDE A PÁGINA DE LOGIN ABRE no computador do dono — funções puras.
 *
 * Sem escolha, vale o navegador padrão do sistema. Só que o padrão pode não
 * ser o navegador em que a conta do ChatGPT está aberta: aí o dono cai em
 * outra conta, ou em nenhuma, e o login não termina. `--navegador chrome`
 * (ou `edge`) abre a página no navegador certo.
 *
 * Aqui só se decide O QUE tentar, em ordem. Conferir se o programa existe e
 * abri-lo é do script.
 */

export const NAVEGADORES = ["chrome", "edge"] as const;
export type Navegador = (typeof NAVEGADORES)[number];

export type Abertura = {
  comando: string;
  argumentos: string[];
  /** É um caminho inteiro: o script só tenta se o arquivo existir. */
  exigeArquivo: boolean;
};

const NO_WINDOWS: Record<Navegador, string[]> = {
  chrome: ["Google", "Chrome", "Application", "chrome.exe"],
  edge: ["Microsoft", "Edge", "Application", "msedge.exe"],
};

const NO_MAC: Record<Navegador, string> = {
  chrome: "Google Chrome",
  edge: "Microsoft Edge",
};

const NO_LINUX: Record<Navegador, string> = {
  chrome: "google-chrome",
  edge: "microsoft-edge",
};

/** `undefined` (opção ausente) é "o padrão do sistema"; nome errado é erro. */
export function navegadorPedido(texto: string | undefined): Navegador | null {
  if (texto === undefined) return null;
  const nome = texto.trim().toLowerCase();
  const achado = NAVEGADORES.find((n) => n === nome);
  if (!achado) {
    throw new Error(
      `Navegador desconhecido em --navegador. Use ${NAVEGADORES.join(" ou ")}.`,
    );
  }
  return achado;
}

/** O navegador padrão do sistema. */
export function aberturaPadrao(plataforma: string, endereco: string): Abertura {
  if (plataforma === "win32") {
    return {
      comando: "rundll32",
      argumentos: ["url.dll,FileProtocolHandler", endereco],
      exigeArquivo: false,
    };
  }
  return {
    comando: plataforma === "darwin" ? "open" : "xdg-open",
    argumentos: [endereco],
    exigeArquivo: false,
  };
}

/**
 * As tentativas para um navegador escolhido, em ordem. No Windows são os
 * lugares onde o instalador costuma pôr o programa; lista vazia quer dizer
 * que não há onde procurar, e o script cai no padrão.
 */
export function aberturasDoNavegador(
  navegador: Navegador,
  plataforma: string,
  ambiente: Record<string, string | undefined>,
  endereco: string,
): Abertura[] {
  if (plataforma === "win32") {
    const raizes = [
      ambiente.ProgramFiles,
      ambiente["ProgramFiles(x86)"],
      ambiente.LOCALAPPDATA,
    ].filter((raiz): raiz is string => Boolean(raiz));
    return [...new Set(raizes)].map((raiz) => ({
      comando: path.win32.join(raiz, ...NO_WINDOWS[navegador]),
      argumentos: [endereco],
      exigeArquivo: true,
    }));
  }
  if (plataforma === "darwin") {
    return [
      {
        comando: "open",
        argumentos: ["-a", NO_MAC[navegador], endereco],
        exigeArquivo: false,
      },
    ];
  }
  return [
    {
      comando: NO_LINUX[navegador],
      argumentos: [endereco],
      exigeArquivo: false,
    },
  ];
}
