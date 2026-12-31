/**
 * O LOGIN DO DUKE NO COMPUTADOR DO DONO.
 *
 *   npx tsx scripts/chatgpt-plano/duke.ts entrar [--navegador <chrome|edge>]
 *   npx tsx scripts/chatgpt-plano/duke.ts provar [--modelo <slug>] [--renovar-ja]
 *   npx tsx scripts/chatgpt-plano/duke.ts enviar --email <login no Tetteo>
 *   npx tsx scripts/chatgpt-plano/duke.ts situacao
 *   npx tsx scripts/chatgpt-plano/duke.ts modelo --email <login no Tetteo> [--modelo <slug>]
 *   npx tsx scripts/chatgpt-plano/duke.ts perguntar --email <login no Tetteo> --pergunta "<texto>" [--unidade <nome>] [--foto <arquivo>] [--depois "<pergunta seguinte>"]
 *   npx tsx scripts/chatgpt-plano/duke.ts canal --email <login no Tetteo> [--ligar <instância> [--substituir]] [--parear] [--desparear] [--pausar] [--retomar] [--unidade <nome>] [--sem-unidade]
 *
 * O retorno do login oficial da OpenAI é em 127.0.0.1, que só alcança o
 * computador com o navegador — por isso o login acontece aqui, e não na VPS.
 * Depois de `enviar`, os tokens saem deste computador: só o servidor renova.
 *
 * As regras (o que vai no endereço, o que se aceita de volta, a validação do
 * ID token, o corpo da chamada) moram em `src/server/ia/chatgpt-plano/` e têm
 * teste. Este arquivo é só a cola: navegador, porta, arquivo e ssh.
 *
 * NADA daqui imprime token. Quem entra e autoriza é o dono, no navegador.
 */

import { spawn } from "node:child_process";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";

import {
  FalhaDoMotor,
  type PedidoAoMotor,
} from "../../src/server/agente/tipos";
import {
  conferirRetorno,
  enderecoDeAutorizacao,
  novaTentativa,
  novoHostId,
} from "../../src/server/ia/chatgpt-plano/autorizacao";
import {
  CAMINHO_DE_RETORNO,
  ESCOPO_DO_PLANO,
} from "../../src/server/ia/chatgpt-plano/constantes";
import {
  argumentosDoSsh,
  destinoDoEnvio,
  type RotaInterna,
} from "../../src/server/ia/chatgpt-plano/envio";
import {
  buscarDescoberta,
  buscarJwks,
  validarIdToken,
} from "../../src/server/ia/chatgpt-plano/id-token";
import { listarModelos } from "../../src/server/ia/chatgpt-plano/modelos";
import { motorChatgpt } from "../../src/server/ia/chatgpt-plano/motor";
import {
  aberturaPadrao,
  aberturasDoNavegador,
  navegadorPedido,
  type Navegador,
} from "../../src/server/ia/chatgpt-plano/navegador";
import {
  montarRegistro,
  registroDeCredencial,
  type RegistroDeCredencial,
} from "../../src/server/ia/chatgpt-plano/registro";
import {
  ErroDeTokens,
  renovarTokens,
  trocarCodigo,
} from "../../src/server/ia/chatgpt-plano/tokens";
import { tipoPelaAssinatura } from "../../src/server/tipo-de-arquivo";

// ---------------------------------------------------------------------------
// Os arquivos locais — fora de qualquer repositório, só do usuário.
// ---------------------------------------------------------------------------

const PASTA = path.join(os.homedir(), ".config", "tetteo", "chatgpt-plano");
const arquivo = (nome: string) => path.join(PASTA, nome);

/** O que sobra no computador depois do envio: nenhum token. */
type Mapeamento = Pick<
  RegistroDeCredencial,
  | "email"
  | "issuer"
  | "subject"
  | "client_id"
  | "ext_agent_host_id"
  | "saved_at"
> & { enviado_em?: string };

async function garantirPasta(): Promise<void> {
  await mkdir(PASTA, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") return;
  // No Windows o modo não vale: tira a herança e deixa só o usuário atual.
  await new Promise<void>((resolver) => {
    const processo = spawn(
      "icacls",
      [
        PASTA,
        "/inheritance:r",
        "/grant:r",
        `${os.userInfo().username}:(OI)(CI)F`,
      ],
      { stdio: "ignore" },
    );
    processo.on("close", () => resolver());
    processo.on("error", () => resolver());
  });
}

async function ler(nome: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(arquivo(nome), "utf8")) as unknown;
  } catch {
    return null;
  }
}

/** Grava inteiro ou não grava: arquivo temporário e troca de nome. */
async function gravar(nome: string, dados: unknown): Promise<void> {
  await garantirPasta();
  const temporario = `${arquivo(nome)}.${process.pid}.tmp`;
  await writeFile(temporario, JSON.stringify(dados, null, 2), { mode: 0o600 });
  await rename(temporario, arquivo(nome));
}

async function credencialCompleta(): Promise<RegistroDeCredencial> {
  const lido = registroDeCredencial.safeParse(await ler("credencial.json"));
  if (!lido.success) {
    throw new Error(
      "Não há credencial completa neste computador. Rode `entrar` primeiro. (Depois de `enviar`, os tokens ficam só no servidor.)",
    );
  }
  return lido.data;
}

// ---------------------------------------------------------------------------
// entrar
// ---------------------------------------------------------------------------

type Ouvinte = {
  porta: number;
  esperarRetorno: () => Promise<URLSearchParams>;
  fechar: () => void;
};

/** Escuta em 127.0.0.1. Tenta a porta 1455; ocupada, pega uma livre. */
function abrirOuvinte(): Promise<Ouvinte> {
  return new Promise((resolver, rejeitar) => {
    let entregar: (parametros: URLSearchParams) => void = () => {};
    const chegou = new Promise<URLSearchParams>((r) => {
      entregar = r;
    });

    const servidor = createServer((pedido, resposta) => {
      const url = new URL(pedido.url ?? "/", "http://127.0.0.1");
      if (pedido.method !== "GET" || url.pathname !== CAMINHO_DE_RETORNO) {
        resposta.writeHead(404).end();
        return;
      }
      resposta
        .writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end(
          '<!doctype html><meta charset="utf-8"><title>Tetteo</title><p>Pronto. Pode fechar esta aba e voltar para a conversa.</p>',
        );
      entregar(url.searchParams);
    });

    servidor.once("error", (erro: NodeJS.ErrnoException) => {
      if (erro.code !== "EADDRINUSE") return rejeitar(erro);
      servidor.once("error", rejeitar);
      servidor.listen(0, "127.0.0.1");
    });
    servidor.on("listening", () => {
      const endereco = servidor.address();
      if (typeof endereco !== "object" || !endereco) {
        return rejeitar(new Error("o ouvinte do retorno não subiu"));
      }
      resolver({
        porta: endereco.port,
        esperarRetorno: () =>
          Promise.race([
            chegou,
            new Promise<never>((_, r) => {
              setTimeout(
                () =>
                  r(
                    new Error(
                      "O login não foi concluído em 5 minutos. Se a página da OpenAI mostrou um erro, anote o que ela disse.",
                    ),
                  ),
                300_000,
              ).unref();
            }),
          ]),
        fechar: () => servidor.close(),
      });
    });
    servidor.listen(1455, "127.0.0.1");
  });
}

async function existe(caminho: string): Promise<boolean> {
  try {
    await access(caminho);
    return true;
  } catch {
    return false;
  }
}

/** Abre no navegador pedido; sem pedido, ou sem achá-lo, no padrão do sistema. */
async function abrirNavegador(
  endereco: string,
  navegador: Navegador | null,
  aoFalhar: () => void,
): Promise<void> {
  let abertura = aberturaPadrao(process.platform, endereco);
  if (navegador) {
    const tentativas = aberturasDoNavegador(
      navegador,
      process.platform,
      process.env,
      endereco,
    );
    let achada: (typeof tentativas)[number] | undefined;
    for (const tentativa of tentativas) {
      if (!tentativa.exigeArquivo || (await existe(tentativa.comando))) {
        achada = tentativa;
        break;
      }
    }
    if (achada) {
      abertura = achada;
    } else {
      console.log(
        `Não achei o ${navegador} neste computador. Abrindo no navegador padrão.`,
      );
    }
  }
  const processo = spawn(abertura.comando, abertura.argumentos, {
    stdio: "ignore",
    detached: true,
  });
  processo.on("error", aoFalhar);
  processo.unref();
}

async function entrar(navegador: Navegador | null): Promise<void> {
  const maquinaLida = (await ler("maquina.json")) as {
    hostId?: unknown;
  } | null;
  const hostId =
    typeof maquinaLida?.hostId === "string" ? maquinaLida.hostId : novoHostId();
  await gravar("maquina.json", { hostId });

  const anterior = (await ler(
    "credencial.json",
  )) as Partial<RegistroDeCredencial> | null;
  const ouvinte = await abrirOuvinte();
  const tentativa = novaTentativa(ouvinte.porta, anterior?.client_id ?? null);
  const dicas = {
    hostId,
    idTokenHint: anterior?.id_token,
    loginHint: anterior?.email ?? undefined,
  };

  console.log(
    "Abrindo a página da OpenAI no navegador. Entre na sua conta e autorize o Tetteo.",
  );
  await abrirNavegador(
    enderecoDeAutorizacao(tentativa, dicas),
    navegador,
    () => {
      // Sem a dica do ID token: endereço com ela não deve ir para a tela.
      console.log("Não consegui abrir o navegador. Abra este endereço:");
      console.log(
        enderecoDeAutorizacao(tentativa, {
          hostId,
          loginHint: dicas.loginHint,
        }),
      );
    },
  );

  let parametros: URLSearchParams;
  try {
    parametros = await ouvinte.esperarRetorno();
  } finally {
    ouvinte.fechar();
  }

  const retorno = conferirRetorno(tentativa, parametros);
  if (retorno.tipo === "negado") {
    throw new Error("Você não autorizou o acesso. Nada foi salvo.");
  }
  if (retorno.tipo === "erro") {
    throw new Error(`O retorno do login foi recusado: ${retorno.motivo}.`);
  }

  const tokens = await trocarCodigo({
    clientId: retorno.clientId,
    code: retorno.code,
    verificador: tentativa.verificador,
    redirectUri: tentativa.redirectUri,
  });
  if (!tokens.idToken) throw new Error("A OpenAI não devolveu o ID token.");

  const descoberta = await buscarDescoberta();
  const identidade = validarIdToken(tokens.idToken, {
    jwks: await buscarJwks(descoberta.jwksUri),
    clientId: retorno.clientId,
    nonce: tentativa.nonce,
  });
  if (anterior?.subject && anterior.subject !== identidade.sujeito) {
    throw new Error(
      "A conta que entrou não é a mesma do registro salvo. Nada foi alterado.",
    );
  }

  if (!tokens.escopos.includes(ESCOPO_DO_PLANO)) {
    // Sem o uso do plano o login vale, mas a IA não responde. Guarda só o
    // mapeamento, para a próxima tentativa reaproveitar o registro.
    await gravar("credencial.json", {
      email: identidade.email,
      issuer: "https://auth.openai.com",
      subject: identidade.sujeito,
      client_id: retorno.clientId,
      ext_agent_host_id: hostId,
      saved_at: new Date().toISOString(),
    } satisfies Mapeamento);
    throw new Error(
      "O login funcionou, mas o uso do plano do ChatGPT não foi autorizado. Rode `entrar` de novo e aceite o uso do plano.",
    );
  }

  await gravar(
    "credencial.json",
    montarRegistro({
      tokens,
      identidade,
      clientId: retorno.clientId,
      hostId,
      agora: new Date(),
    }),
  );
  console.log(
    `Login concluído para ${identidade.email ?? "a sua conta"}. Próximo passo: provar.`,
  );
}

// ---------------------------------------------------------------------------
// provar
// ---------------------------------------------------------------------------

/** Renova e GRAVA na hora: o token de renovação antigo morre ao ser usado. */
async function renovarLocal(
  registro: RegistroDeCredencial,
): Promise<RegistroDeCredencial> {
  const novos = await renovarTokens({
    clientId: registro.client_id,
    refreshToken: registro.refresh_token,
  });
  const atualizado: RegistroDeCredencial = {
    ...registro,
    access_token: novos.accessToken,
    refresh_token: novos.refreshToken,
    id_token: novos.idToken ?? registro.id_token,
    expires_in: novos.expiraEmSegundos,
    scopes: novos.escopos.length ? novos.escopos : registro.scopes,
    saved_at: new Date().toISOString(),
    earliest_refresh_at: novos.renovarAPartirDe?.toISOString() ?? null,
  };
  await gravar("credencial.json", atualizado);
  return atualizado;
}

const pergunta = (texto: string): PedidoAoMotor => ({
  instrucoes: "Responda em português, em uma frase curta.",
  entrada: [{ tipo: "usuario", partes: [{ tipo: "texto", texto }] }],
  ferramentas: [],
});

async function provar(
  modeloPedido: string | undefined,
  renovarJa: boolean,
): Promise<void> {
  let registro = await credencialCompleta();

  // Só renova antes se o acesso não dá nem para a primeira pergunta. A OpenAI
  // libera a renovação poucos minutos antes do vencimento: com margem maior
  // aqui, a prova pediria cedo demais e nunca chegaria à renovação forçada.
  const vence = Date.parse(registro.saved_at) + registro.expires_in * 1000;
  if (vence - Date.now() < 60_000) {
    registro = await renovarLocal(registro);
    console.log("O acesso tinha vencido e foi renovado antes da prova.");
  }

  const modelos = await listarModelos(registro.access_token);
  console.log("Modelos liberados na sua conta:");
  for (const m of modelos) console.log(`  - ${m.nome}  [${m.slug}]`);

  const modelo = modeloPedido ?? modelos[0]?.slug;
  if (!modelo || !modelos.some((m) => m.slug === modelo)) {
    throw new Error("Escolha um modelo da lista acima com --modelo <slug>.");
  }

  const motor = motorChatgpt({
    modelo,
    tokenDeAcesso: async (opcoes) => {
      if (opcoes?.forcar) registro = await renovarLocal(registro);
      return registro.access_token;
    },
  });

  const primeira = await motor.responder(
    pergunta("Diga exatamente: Duke no ar."),
  );
  console.log(
    `1) O modelo ${primeira.modelo} respondeu: ${primeira.texto} (tokens: ${primeira.consumo.entrada} de entrada, ${primeira.consumo.saida} de saída)`,
  );

  const liberada = registro.earliest_refresh_at
    ? Date.parse(registro.earliest_refresh_at)
    : 0;
  // `--renovar-ja` tenta antes do horário que a OpenAI informou. A
  // documentação não diz o que acontece nesse caso: é decisão do dono.
  if (liberada > Date.now() && !renovarJa) {
    console.log(
      `2) A OpenAI só permite renovar esta sessão a partir de ${new Date(liberada).toLocaleTimeString("pt-BR")}. Rode \`provar\` de novo depois desse horário para a prova da renovação.`,
    );
  } else {
    registro = await renovarLocal(registro);
    console.log("2) Renovação forçada concluída e gravada.");
    const segunda = await motor.responder(
      pergunta("Diga exatamente: Duke segue no ar."),
    );
    console.log(
      `3) Depois da renovação, ${segunda.modelo} respondeu: ${segunda.texto}`,
    );
  }

  // A sonda de ferramenta: registra COMO a OpenAI devolve um pedido de
  // ferramenta nesta rota. O plano do ciclo (marco 2) depende deste formato.
  const sonda = await motor.responder({
    instrucoes: "Use a ferramenta disponível para atender ao pedido.",
    entrada: [
      {
        tipo: "usuario",
        partes: [
          { tipo: "texto", texto: "Use a ferramenta eco com o texto: teste" },
        ],
      },
    ],
    ferramentas: [
      {
        nome: "eco",
        descricao: "Devolve o texto recebido.",
        parametros: {
          type: "object",
          properties: {
            texto: { type: "string", description: "O texto a devolver" },
          },
          required: ["texto"],
          additionalProperties: false,
        },
      },
    ],
  });
  console.log(
    `4) Sonda de ferramenta — chamadas: ${JSON.stringify(sonda.chamadas)}`,
  );
  console.log(
    `   Tipos dos itens de saída: ${sonda.itensDeSaida
      .map((item) => String((item as { type?: unknown }).type))
      .join(", ")}`,
  );
}

// ---------------------------------------------------------------------------
// enviar
// ---------------------------------------------------------------------------

/**
 * Chama UMA rota interna do Duke no servidor, por `ssh … docker exec`. O corpo
 * vai pela ENTRADA PADRÃO: nunca em argumento de comando. A saída do servidor
 * é "<status> <resposta>".
 */
async function chamarServidor(
  rota: RotaInterna,
  corpo: unknown,
): Promise<{ status: number; texto: string }> {
  const destino = destinoDoEnvio.safeParse(await ler("destino.json"));
  if (!destino.success) {
    throw new Error(
      `Falta ${arquivo("destino.json")} com { "ssh": "usuario@servidor", "chave": "caminho da chave", "filtroDoConteiner": "nome do contêiner do Tetteo" }.`,
    );
  }

  const saida = await new Promise<string>((resolver, rejeitar) => {
    const processo = spawn("ssh", argumentosDoSsh(destino.data, rota), {
      stdio: ["pipe", "pipe", "inherit"],
    });
    let recebido = "";
    processo.stdout.setEncoding("utf8");
    processo.stdout.on("data", (pedaco: string) => {
      recebido += pedaco;
    });
    processo.on("error", rejeitar);
    processo.on("close", () => resolver(recebido.trim()));
    processo.stdin.end(JSON.stringify(corpo));
  });

  const espaco = saida.indexOf(" ");
  const status = Number(espaco < 0 ? saida : saida.slice(0, espaco));
  return {
    status: Number.isInteger(status) ? status : 0,
    texto: espaco < 0 ? "" : saida.slice(espaco + 1),
  };
}

function lerJson(texto: string): Record<string, unknown> | null {
  try {
    const lido: unknown = JSON.parse(texto);
    return typeof lido === "object" && lido !== null
      ? (lido as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** O motivo que o servidor deu, ou o começo do que ele respondeu. */
function motivo(resposta: { status: number; texto: string }): string {
  const erro = lerJson(resposta.texto)?.erro;
  if (typeof erro === "string") return erro;
  return resposta.texto.slice(0, 300) || `sem resposta (${resposta.status})`;
}

async function enviar(email: string): Promise<void> {
  const registro = await credencialCompleta();
  // A credencial vai pela entrada padrão. Em nenhum argumento.
  const resposta = await chamarServidor("importar", {
    usuarioEmail: email,
    registro,
  });
  if (resposta.status !== 200) {
    throw new Error(`O servidor não aceitou a credencial: ${motivo(resposta)}`);
  }

  await gravar("credencial.json", {
    email: registro.email,
    issuer: registro.issuer,
    subject: registro.subject,
    client_id: registro.client_id,
    ext_agent_host_id: registro.ext_agent_host_id,
    saved_at: registro.saved_at,
    enviado_em: new Date().toISOString(),
  } satisfies Mapeamento);
  console.log(
    "Credencial entregue ao servidor. Os tokens foram apagados deste computador: daqui em diante só o servidor renova.",
  );
}

// ---------------------------------------------------------------------------
// modelo e perguntar — falam com o Duke que já está no servidor
// ---------------------------------------------------------------------------

async function modelo(
  email: string,
  escolhido: string | undefined,
): Promise<void> {
  const resposta = await chamarServidor("modelo", {
    usuarioEmail: email,
    ...(escolhido ? { modelo: escolhido } : {}),
  });
  const corpo = lerJson(resposta.texto);

  const disponiveis = Array.isArray(corpo?.disponiveis)
    ? (corpo.disponiveis as { slug: string; nome: string }[])
    : [];
  if (disponiveis.length > 0) {
    console.log("Modelos liberados na sua conta:");
    for (const m of disponiveis) console.log(`  - ${m.nome}  [${m.slug}]`);
  }
  if (resposta.status !== 200 || corpo?.ok !== true) {
    throw new Error(`O servidor não aceitou: ${motivo(resposta)}`);
  }
  console.log(
    typeof corpo.modelo === "string"
      ? `Modelo do Duke no servidor: ${corpo.modelo}${corpo.mudou === true ? " (gravado agora)" : ""}.`
      : "O Duke ainda não tem modelo. Escolha um da lista com --modelo <slug>.",
  );
}

/** A foto de teste da prova: lida do disco e conferida pelos bytes. */
async function fotoDaProva(
  caminho: string,
): Promise<{ mime: string; base64: string }> {
  const bytes = await readFile(caminho);
  const mime = tipoPelaAssinatura(bytes);
  if (!mime) throw new Error("A foto precisa ser JPG, PNG ou WebP.");
  if (bytes.length > 1024 * 1024) {
    throw new Error("A foto da prova pode ter até 1 MB.");
  }
  return { mime, base64: bytes.toString("base64") };
}

/** A resposta do Duke e o resumo do que o ciclo fez para chegar a ela. */
function mostrar(corpo: Record<string, unknown>): void {
  console.log(`Duke: ${String(corpo.resposta)}`);
  console.log("");
  if (corpo.desfecho !== "resposta") {
    console.log(
      `(Aviso fixo do sistema, não resposta do modelo: ${String(corpo.desfecho)}${typeof corpo.falha === "string" ? `, ${corpo.falha}` : ""}.)`,
    );
  }
  const consumo = corpo.consumo as { entrada: number; saida: number };
  console.log(
    `Modelo: ${String(corpo.modelo)} | chamadas ao modelo: ${String(corpo.chamadasAoModelo)} | tempo: ${(Number(corpo.duracaoMs) / 1000).toFixed(1)} s | tokens: ${consumo.entrada} de entrada, ${consumo.saida} de saída`,
  );
  const consultas = corpo.consultas as {
    ferramenta: string;
    argumentos: string;
    ok: boolean;
    caracteres: number;
    duracaoMs: number;
  }[];
  for (const c of consultas) {
    console.log(
      `Consulta: ${c.ferramenta} ${c.argumentos} → ${c.ok ? "ok" : "recusada"} (${c.caracteres} caracteres, ${c.duracaoMs} ms)`,
    );
  }
}

async function perguntar(
  email: string,
  pergunta: string,
  d: { unidade?: string; foto?: string; depois?: string },
): Promise<void> {
  const resposta = await chamarServidor("prova", {
    usuarioEmail: email,
    pergunta,
    ...(d.unidade ? { unidade: d.unidade } : {}),
    ...(d.foto ? { foto: await fotoDaProva(d.foto) } : {}),
    ...(d.depois ? { depois: d.depois } : {}),
  });
  const corpo = lerJson(resposta.texto);
  if (resposta.status !== 200 || corpo?.ok !== true) {
    throw new Error(`O Duke não respondeu: ${motivo(resposta)}`);
  }

  mostrar(corpo);
  if (!d.depois) return;
  console.log("");
  console.log(`Pergunta seguinte, já sem a foto: ${d.depois}`);
  if (typeof corpo.depois === "object" && corpo.depois !== null) {
    mostrar(corpo.depois as Record<string, unknown>);
  } else {
    console.log("(Não rodou: a primeira pergunta ficou sem resposta.)");
  }
}

// ---------------------------------------------------------------------------
// canal — o número de WhatsApp do Duke
// ---------------------------------------------------------------------------

const tem = (nome: string) => resto.includes(`--${nome}`);

function pedidoDoCanal(email: string): Record<string, unknown> {
  const base = { usuarioEmail: email };
  const instancia = opcao("ligar");
  if (tem("ligar")) {
    if (!instancia) throw new Error("Informe a instância: --ligar <nome>.");
    return {
      ...base,
      acao: "ligar",
      instancia,
      ...(tem("substituir") ? { substituir: true } : {}),
    };
  }
  for (const acao of ["parear", "desparear", "pausar", "retomar"]) {
    if (tem(acao)) return { ...base, acao };
  }
  if (tem("sem-unidade")) return { ...base, acao: "unidade", unidade: null };
  if (tem("unidade")) {
    const unidade = opcao("unidade");
    if (!unidade) throw new Error("Informe a unidade: --unidade <nome>.");
    return { ...base, acao: "unidade", unidade };
  }
  return { ...base, acao: "situacao" };
}

const simOuNao = (valor: unknown) =>
  valor === true
    ? "sim"
    : valor === false
      ? "não"
      : "não foi possível conferir";

async function canal(email: string): Promise<void> {
  const pedido = pedidoDoCanal(email);
  const resposta = await chamarServidor("canal", pedido);
  const corpo = lerJson(resposta.texto);
  if (resposta.status !== 200 || corpo?.ok !== true) {
    throw new Error(`O servidor não aceitou: ${motivo(resposta)}`);
  }

  switch (pedido.acao) {
    case "ligar":
      console.log(
        `Número do Duke ligado à instância ${String(corpo.instancia)}. Próximo passo: canal --parear.`,
      );
      return;
    case "parear": {
      const codigo = String(corpo.codigo);
      const ate = new Date(String(corpo.validoAte)).toLocaleTimeString(
        "pt-BR",
        {
          hour: "2-digit",
          minute: "2-digit",
        },
      );
      console.log(
        `Código de pareamento: ${codigo.slice(0, 3)} ${codigo.slice(3)}`,
      );
      console.log(
        `Envie só esse código, do seu WhatsApp, para o número do Duke. Vale até ${ate} e serve uma vez.`,
      );
      return;
    }
    case "desparear":
      console.log(
        Number(corpo.revogados) > 0
          ? "Aparelho despareado. O Duke não lê nem responde até parear de novo."
          : "Não havia aparelho pareado.",
      );
      return;
    case "pausar":
    case "retomar":
      console.log(corpo.pausado === true ? "Duke pausado." : "Duke retomado.");
      return;
    case "unidade":
      console.log(
        typeof corpo.unidadePadrao === "string"
          ? `Unidade padrão do Duke: ${corpo.unidadePadrao}.`
          : "O Duke ficou sem unidade padrão.",
      );
      return;
  }

  const numero = corpo.canal as Record<string, unknown> | null;
  if (!numero) {
    console.log("O Duke ainda não tem um número ligado.");
  } else {
    console.log(`Instância: ${String(numero.instancia)}`);
    console.log(
      `Número conectado ao WhatsApp: ${simOuNao(numero.numeroConectado)}`,
    );
    console.log(
      `Mensagens chegando ao Duke: ${simOuNao(numero.webhookNoDuke)}`,
    );
    console.log(
      `Aparelho pareado: ${corpo.aparelho ? String(corpo.aparelho) : "nenhum"}`,
    );
    console.log(`Pausado: ${simOuNao(numero.pausado)}`);
    console.log(
      `Unidade padrão: ${numero.unidadePadrao ? String(numero.unidadePadrao) : "nenhuma"}`,
    );
    console.log(
      `Última mensagem recebida: ${numero.ultimaMensagemRecebidaEm ? new Date(String(numero.ultimaMensagemRecebidaEm)).toLocaleString("pt-BR") : "nenhuma ainda"}`,
    );
  }
  console.log(`Modelo: ${corpo.modelo ? String(corpo.modelo) : "nenhum"}`);
  const contas = (corpo.contasParticulares ?? []) as {
    nome: string;
    instancia: string;
    atendendo: boolean;
  }[];
  if (contas.length > 0) {
    console.log(
      "Suas contas particulares em Atendimentos (de onde o número pode vir):",
    );
    for (const conta of contas) {
      console.log(
        `  - ${conta.nome}: instância ${conta.instancia}${conta.atendendo ? " (ainda atendendo: desligue antes de ligar ao Duke)" : ""}`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// situacao
// ---------------------------------------------------------------------------

async function situacao(): Promise<void> {
  const bruto = (await ler("credencial.json")) as
    | (Partial<RegistroDeCredencial> & {
        enviado_em?: string;
      })
    | null;
  if (!bruto) {
    console.log("Nenhum login feito neste computador ainda.");
    return;
  }
  console.log(`Conta: ${bruto.email ?? "(sem e-mail)"}`);
  console.log(`Registro na OpenAI: ${bruto.client_id ? "feito" : "não feito"}`);
  if (registroDeCredencial.safeParse(bruto).success && bruto.saved_at) {
    const vence = Date.parse(bruto.saved_at) + (bruto.expires_in ?? 0) * 1000;
    console.log(
      `Tokens neste computador: sim (acesso vence às ${new Date(vence).toLocaleTimeString("pt-BR")})`,
    );
  } else {
    console.log(
      `Tokens neste computador: não${bruto.enviado_em ? ` (enviados ao servidor em ${new Date(bruto.enviado_em).toLocaleString("pt-BR")})` : ""}`,
    );
  }
}

// ---------------------------------------------------------------------------
// a porta de entrada
// ---------------------------------------------------------------------------

const MENSAGENS: Record<FalhaDoMotor["tipo"], string> = {
  "limite-do-plano":
    "Limite de uso do seu plano atingido. Veja em https://chatgpt.com/settings/usage",
  indisponivel: "A OpenAI não respondeu agora. Tente de novo em instantes.",
  "nao-elegivel":
    "A OpenAI recusou este acesso para a sua conta (política ou região).",
  "capacidade-nao-suportada":
    "O pedido usou algo que este acesso não aceita. É defeito do script.",
  "acesso-recusado": "A OpenAI recusou a credencial. Rode `entrar` de novo.",
  "resposta-incompleta": "A resposta não chegou inteira. Tente de novo.",
  defeito: "Erro inesperado na chamada. É defeito do script.",
};

function explicar(erro: unknown): string {
  if (erro instanceof FalhaDoMotor) {
    return `${MENSAGENS[erro.tipo]} [${erro.detalhe}]`;
  }
  if (erro instanceof ErroDeTokens) {
    return erro.definitivo
      ? `A sessão não vale mais (${erro.codigo}). Rode \`entrar\` de novo.`
      : `O servidor de tokens da OpenAI não respondeu (${erro.codigo}). Tente de novo.`;
  }
  return erro instanceof Error ? erro.message : "erro desconhecido";
}

const [comando, ...resto] = process.argv.slice(2);

function opcao(nome: string): string | undefined {
  const indice = resto.indexOf(`--${nome}`);
  return indice >= 0 ? resto[indice + 1] : undefined;
}

const comandos: Record<string, () => Promise<void>> = {
  entrar: async () => entrar(navegadorPedido(opcao("navegador"))),
  provar: () => provar(opcao("modelo"), resto.includes("--renovar-ja")),
  enviar: () => {
    const email = opcao("email");
    if (!email) {
      throw new Error("Informe --email com o seu e-mail de login no Tetteo.");
    }
    return enviar(email);
  },
  situacao,
  modelo: () => {
    const email = opcao("email");
    if (!email) {
      throw new Error("Informe --email com o seu e-mail de login no Tetteo.");
    }
    return modelo(email, opcao("modelo"));
  },
  perguntar: () => {
    const email = opcao("email");
    const pergunta = opcao("pergunta");
    if (!email || !pergunta) {
      throw new Error(
        'Informe --email com o seu login no Tetteo e --pergunta "o que você quer saber".',
      );
    }
    return perguntar(email, pergunta, {
      unidade: opcao("unidade"),
      foto: opcao("foto"),
      depois: opcao("depois"),
    });
  },
  canal: () => {
    const email = opcao("email");
    if (!email) {
      throw new Error("Informe --email com o seu e-mail de login no Tetteo.");
    }
    return canal(email);
  },
};

const executar = comando ? comandos[comando] : undefined;
if (!executar) {
  console.log(
    'Uso: npx tsx scripts/chatgpt-plano/duke.ts <entrar|provar|enviar|situacao|modelo|perguntar|canal> [--navegador <chrome|edge>] [--modelo <slug>] [--renovar-ja] [--email <login no Tetteo>] [--pergunta "<texto>"] [--unidade <nome>] [--foto <arquivo>] [--depois "<pergunta seguinte>"] [--ligar <instância>] [--substituir] [--parear] [--desparear] [--pausar] [--retomar] [--sem-unidade]',
  );
  process.exitCode = 1;
} else {
  Promise.resolve()
    .then(executar)
    .catch((erro: unknown) => {
      console.error(explicar(erro));
      process.exitCode = 1;
    });
}
