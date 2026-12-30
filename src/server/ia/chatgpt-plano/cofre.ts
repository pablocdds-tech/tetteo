import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";

/**
 * O COFRE — onde os tokens do ChatGPT ficam ilegíveis.
 *
 * AES-256-GCM, no mesmo padrão das credenciais de canal do atendimento. Duas
 * coisas amarram cada token ao seu lugar:
 *
 *   a chave    deriva de `DUKE_CREDENTIAL_KEY` (ou de `AUTH_SECRET`) com um
 *              rótulo próprio — a mesma semente não abre o cofre de outro
 *              módulo;
 *   o escopo   organização, usuário e conexão entram como dado autenticado:
 *              um token copiado para outra linha do banco não decifra.
 *
 * Trocar `AUTH_SECRET` sem preservar a chave efetiva torna o cofre ilegível.
 * O efeito é o dono precisar entrar de novo, nunca um token exposto.
 */

type Ambiente = Record<string, string | undefined>;

export type EscopoDoCofre = {
  organizacaoId: string;
  usuarioId: string;
  conexaoId: string;
};

export class CofreIndisponivel extends Error {
  constructor() {
    super("o cofre do Duke não tem chave configurada");
    this.name = "CofreIndisponivel";
  }
}

export class CredencialIlegivel extends Error {
  constructor() {
    super("a credencial guardada não pôde ser lida");
    this.name = "CredencialIlegivel";
  }
}

const ROTULO = "tetteo:duke-chatgpt:v1";
const TAMANHO_MINIMO = 32;

function chave(env: Ambiente): Buffer {
  const semente = env.DUKE_CREDENTIAL_KEY?.trim() || env.AUTH_SECRET;
  if (!semente || semente.length < TAMANHO_MINIMO)
    throw new CofreIndisponivel();
  return createHmac("sha256", semente).update(ROTULO).digest();
}

const amarra = (escopo: EscopoDoCofre) =>
  Buffer.from(
    JSON.stringify([escopo.organizacaoId, escopo.usuarioId, escopo.conexaoId]),
  );

export function cifrar(
  escopo: EscopoDoCofre,
  texto: string,
  env: Ambiente = process.env,
): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(env), iv);
  cifra.setAAD(amarra(escopo));
  const dados = Buffer.concat([cifra.update(texto, "utf8"), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), dados]).toString("base64url");
}

export function decifrar(
  escopo: EscopoDoCofre,
  cifrado: string,
  env: Ambiente = process.env,
): string {
  // Fora do `try`: chave faltando é configuração, não credencial estragada.
  const segredo = chave(env);
  try {
    const dados = Buffer.from(cifrado, "base64url");
    const cifra = createDecipheriv(
      "aes-256-gcm",
      segredo,
      dados.subarray(0, 12),
    );
    cifra.setAAD(amarra(escopo));
    cifra.setAuthTag(dados.subarray(12, 28));
    return Buffer.concat([
      cifra.update(dados.subarray(28)),
      cifra.final(),
    ]).toString("utf8");
  } catch {
    throw new CredencialIlegivel();
  }
}

/**
 * Assina um texto curto com a chave do cofre. Serve para guardar só a PROVA
 * de algo que não pode ficar legível no banco — como o código de pareamento:
 * seis dígitos com um hash comum seriam descobertos por força bruta por quem
 * copiasse o banco. Com a chave do ambiente na conta, a cópia sozinha não
 * basta.
 */
export function assinarNoCofre(
  rotulo: string,
  texto: string,
  env: Ambiente = process.env,
): string {
  return createHmac("sha256", chave(env))
    .update(`${rotulo}\n${texto}`)
    .digest("base64url");
}
