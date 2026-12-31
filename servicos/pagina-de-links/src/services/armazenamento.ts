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
  colecao: "sugestoes" | "eventos",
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
