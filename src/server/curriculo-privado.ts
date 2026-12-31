import { randomBytes } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { pastaDosArquivos } from "./arquivos";

/**
 * O CURRÍCULO DE QUEM SE CANDIDATA — privado, com dono e com fim.
 *
 * Quem envia não tem conta, então não há usuário no registro. A leitura não
 * passa por `/api/arquivos`: tem rota própria, que registra quem abriu.
 */
export const ENTIDADE_CURRICULO = "LinksCandidatura";
export type TipoDeCurriculo = "pdf" | "docx" | "doc";
const MIME: Record<TipoDeCurriculo, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
};
const destinoDe = (caminho: string) => path.join(pastaDosArquivos(), caminho);

/** Grava o arquivo antes da linha: se o banco recusar, `apagar` desfaz. */
export async function guardarCurriculo(
  bytes: Uint8Array,
  tipo: TipoDeCurriculo,
) {
  const caminho = path.posix.join(
    "curriculos",
    `${randomBytes(24).toString("hex")}.${tipo}`,
  );
  await mkdir(path.dirname(destinoDe(caminho)), { recursive: true });
  await writeFile(destinoDe(caminho), bytes, { flag: "wx", mode: 0o600 });
  return {
    apagar: () => apagarBytes(caminho),
    registrar: (
      tx: Prisma.TransactionClient,
      dono: { organizacaoId: string; unidadeId: string; candidaturaId: string },
    ) =>
      tx.arquivo.create({
        data: {
          organizacaoId: dono.organizacaoId,
          unidadeId: dono.unidadeId,
          caminho,
          tipo: MIME[tipo],
          tamanho: bytes.length,
          nomeOriginal: `curriculo.${tipo}`,
          permissaoLeitura: "links.candidaturas",
          entidade: ENTIDADE_CURRICULO,
          entidadeId: dono.candidaturaId,
        },
        select: { id: true },
      }),
  };
}

export const lerCurriculo = (caminho: string) =>
  readFile(destinoDe(caminho)).catch(() => null);

export async function apagarBytes(caminho: string) {
  await unlink(destinoDe(caminho)).catch((e: NodeJS.ErrnoException) => {
    // Já não existe: o que se queria. Outro erro precisa aparecer.
    if (e.code !== "ENOENT") throw e;
  });
}
