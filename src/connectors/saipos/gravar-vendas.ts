import type { Prisma } from "@prisma/client";
import type { normalizarVenda } from "./normalizar";

/** Upsert idempotente: versão antiga nunca sobrescreve a mais nova. */
export async function gravarVendas(
  tx: Prisma.TransactionClient,
  vinculo: { organizacaoId: string; unidadeId: string },
  registros: Iterable<ReturnType<typeof normalizarVenda>>,
) {
  for (const registro of registros) {
    const chave = {
      organizacaoId: vinculo.organizacaoId,
      unidadeId: vinculo.unidadeId,
      vendaExternaId: registro.vendaExternaId,
    };
    const anterior = await tx.saiposVenda.findUnique({
      where: { organizacaoId_unidadeId_vendaExternaId: chave },
    });
    if (anterior && anterior.alteradaNoSaiposEm > registro.alteradaNoSaiposEm)
      continue;
    const mesmaVersao =
      anterior?.alteradaNoSaiposEm.getTime() ===
      registro.alteradaNoSaiposEm.getTime();
    if (
      mesmaVersao &&
      (!registro.canalImportado ||
        (anterior.canalImportado &&
          anterior.modalidade === registro.modalidade &&
          anterior.origem === registro.origem))
    )
      continue;
    const atualizacao = mesmaVersao
      ? {
          modalidade: registro.modalidade,
          origem: registro.origem,
          canalImportado: registro.canalImportado,
        }
      : registro;
    const salvo = await tx.saiposVenda.upsert({
      where: { organizacaoId_unidadeId_vendaExternaId: chave },
      create: { ...chave, ...registro },
      update: atualizacao,
    });
    const resumir = (r: {
      totalCentavos: number;
      cancelada: boolean;
      dataTurno: string;
      modalidade?: number | null;
      origem?: string | null;
      canalImportado?: boolean;
    }) => ({
      totalCentavos: r.totalCentavos,
      cancelada: r.cancelada,
      dataTurno: r.dataTurno,
      modalidade: r.modalidade ?? null,
      origem: r.origem ?? null,
      canalImportado: r.canalImportado ?? false,
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: vinculo.organizacaoId,
        unidadeId: vinculo.unidadeId,
        entidade: "SaiposVenda",
        entidadeId: salvo.id,
        acao: anterior ? "ALTEROU" : "CRIOU",
        valoresAntes: anterior ? resumir(anterior) : undefined,
        valoresDepois: resumir(salvo),
      },
    });
  }
}
