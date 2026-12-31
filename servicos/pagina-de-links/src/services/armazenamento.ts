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
  colecao: "sugestoes" | "eventos" | "candidaturas",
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
export async function lerLista<T>(colecao: "reservas"): Promise<T[]> {
  try {
    return JSON.parse(
      await fs.readFile(path.join(pasta(), `${colecao}.json`), "utf8"),
    ) as T[];
  } catch {
    return [];
  }
}

export async function gravarLista<T>(
  colecao: "reservas",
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
