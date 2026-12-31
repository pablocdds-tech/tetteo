import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Persistência local em arquivo (um JSON por linha), para rodar sem banco.
 * Em produção isto dá lugar às tabelas de docs/database, atrás da mesma função.
 */
const pasta = () =>
  path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR || ".dados");

export async function acrescentar(
  colecao: "sugestoes" | "eventos" | "candidaturas" | "auditoria",
  registro: object,
): Promise<void> {
  await fs.mkdir(pasta(), { recursive: true });
  await fs.appendFile(
    path.join(pasta(), `${colecao}.jsonl`),
    `${JSON.stringify(registro)}\n`,
    "utf8",
  );
}

/** Freio simples por chave, em memória: no máximo `limite` em `janelaMs`. */
const usos = new Map<string, number[]>();
export function dentroDoLimite(
  chave: string,
  limite: number,
  janelaMs: number,
  agora = Date.now(),
): boolean {
  const recentes = (usos.get(chave) ?? []).filter((t) => agora - t < janelaMs);
  if (recentes.length >= limite) return false;
  recentes.push(agora);
  usos.set(chave, recentes);
  return true;
}

/** Lista inteira em um arquivo JSON (reservas): precisa ler, decidir e gravar sem ninguém no meio. */
export async function lerLista<T>(
  colecao: "reservas" | "bloqueios",
): Promise<T[]> {
  try {
    return JSON.parse(
      await fs.readFile(path.join(pasta(), `${colecao}.json`), "utf8"),
    ) as T[];
  } catch {
    return [];
  }
}

export async function gravarLista<T>(
  colecao: "reservas" | "bloqueios",
  lista: T[],
): Promise<void> {
  await fs.mkdir(pasta(), { recursive: true });
  const destino = path.join(pasta(), `${colecao}.json`);
  await fs.writeFile(`${destino}.tmp`, JSON.stringify(lista, null, 1), "utf8");
  await fs.rename(`${destino}.tmp`, destino); // troca de uma vez: nunca fica um arquivo pela metade
}

/** Uma operação por vez em cada chave, dentro deste processo. Com mais de uma instância, o banco assume este papel. */
const filas = new Map<string, Promise<unknown>>();
export function comTrava<T>(chave: string, fn: () => Promise<T>): Promise<T> {
  const anterior = filas.get(chave) ?? Promise.resolve();
  const atual = anterior.then(fn, fn);
  filas.set(
    chave,
    atual.catch(() => undefined),
  );
  return atual;
}

/** Guarda um arquivo enviado em pasta privada, fora de qualquer rota pública. */
export async function guardarArquivo(
  subpasta: "curriculos",
  nome: string,
  bytes: Uint8Array,
): Promise<string> {
  const dir = path.join(pasta(), subpasta);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, nome), bytes, { mode: 0o600 });
  return `${subpasta}/${nome}`;
}

/** Relógio de teste: só quando o servidor foi iniciado com RELOGIO_DE_TESTE=1. */
export function agoraDoPedido(valor: unknown): Date {
  const t =
    typeof valor === "string" && process.env.RELOGIO_DE_TESTE === "1"
      ? Date.parse(valor)
      : NaN;
  return Number.isFinite(t) ? new Date(t) : new Date();
}

export const quemPediu = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";

type Linhas = "sugestoes" | "candidaturas" | "auditoria";

/** Lê um arquivo de um registro por linha. Linha corrompida é pulada, não derruba a leitura. */
export async function lerLinhas<T>(colecao: Linhas): Promise<T[]> {
  let texto: string;
  try {
    texto = await fs.readFile(path.join(pasta(), `${colecao}.jsonl`), "utf8");
  } catch {
    return [];
  }
  return texto.split("\n").flatMap((l) => {
    if (!l.trim()) return [];
    try {
      return [JSON.parse(l) as T];
    } catch {
      return [];
    }
  });
}

export async function regravarLinhas<T>(
  colecao: Linhas,
  lista: T[],
): Promise<void> {
  await fs.mkdir(pasta(), { recursive: true });
  const destino = path.join(pasta(), `${colecao}.jsonl`);
  await fs.writeFile(
    `${destino}.tmp`,
    lista.map((r) => JSON.stringify(r)).join("\n") + (lista.length ? "\n" : ""),
    "utf8",
  );
  await fs.rename(`${destino}.tmp`, destino);
}

/** Só aceita o formato que nós mesmos gravamos: nada de caminho vindo de fora. */
const CURRICULO =
  /^curriculos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|docx|doc)$/;

export async function lerArquivo(relativo: string): Promise<Buffer | null> {
  if (!CURRICULO.test(relativo)) return null;
  try {
    return await fs.readFile(path.join(pasta(), relativo));
  } catch {
    return null;
  }
}

export async function removerArquivo(relativo: string): Promise<void> {
  if (!CURRICULO.test(relativo)) return;
  await fs.rm(path.join(pasta(), relativo), { force: true });
}

/** Falhas de login: só os erros contam, e um acerto zera a contagem daquela chave. */
const falhas = new Map<string, number[]>();
export function falhasRecentes(
  chave: string,
  janelaMs: number,
  agora = Date.now(),
): number {
  const recentes = (falhas.get(chave) ?? []).filter(
    (t) => agora - t < janelaMs,
  );
  falhas.set(chave, recentes);
  return recentes.length;
}
export function registrarFalha(chave: string, agora = Date.now()): void {
  falhas.set(chave, [...(falhas.get(chave) ?? []), agora]);
}
export function limparFalhas(chave: string): void {
  falhas.delete(chave);
}
