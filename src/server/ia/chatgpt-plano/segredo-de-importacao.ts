import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * O SEGREDO DE IMPORTAÇÃO.
 *
 * A credencial do ChatGPT chega ao servidor por uma rota que fica fora do
 * login — não há sessão num `docker exec`. O que a protege é este segredo:
 * um valor aleatório, gerado a cada subida do contêiner e guardado num
 * arquivo que só existe DENTRO dele.
 *
 * Quem está na internet não conhece o valor. Quem tem acesso root à VPS
 * conhece — e já alcançava o banco e o ambiente de qualquer forma: a rota
 * não dá poder novo a ninguém.
 */

export const ARQUIVO_DO_SEGREDO = path.join(
  os.tmpdir(),
  "tetteo-duke-importacao",
);

const TAMANHO = 64;

export async function prepararSegredoDeImportacao(
  arquivo: string = ARQUIVO_DO_SEGREDO,
): Promise<void> {
  // Apaga antes: `mode` só vale na criação, e o arquivo nasce 0600.
  await rm(arquivo, { force: true });
  await writeFile(arquivo, randomBytes(TAMANHO / 2).toString("hex"), {
    mode: 0o600,
    flag: "wx",
  });
}

export async function segredoConfere(
  recebido: string | null,
  arquivo: string = ARQUIVO_DO_SEGREDO,
): Promise<boolean> {
  if (!recebido) return false;
  let esperado: string;
  try {
    // O caminho é dinâmico de propósito (pasta temporária do contêiner): sem
    // este aviso ao Turbopack, o Next rastrearia o projeto inteiro.
    esperado = (
      await readFile(/*turbopackIgnore: true*/ arquivo, "utf8")
    ).trim();
  } catch {
    return false;
  }
  if (esperado.length !== TAMANHO) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
