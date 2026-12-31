import type { CardapioWebRecebimento, Prisma } from "@prisma/client";
import { ErroCw } from "./config";

export type ConcessaoCw = CardapioWebRecebimento & { dono: string };

/** Confirma, dentro da transação, que esta passagem ainda é a dona do recebimento. */
export async function conferirConcessaoCw(
  tx: Prisma.TransactionClient,
  row: ConcessaoCw,
) {
  const valida = await tx.cardapioWebRecebimento.updateMany({
    where: {
      id: row.id,
      ativo: true,
      revisao: row.revisao,
      concessaoDono: row.dono,
      concessaoAte: { gt: new Date() },
      unidade: {
        ativa: true,
        excluidoEm: null,
        organizacao: { ativa: true, excluidoEm: null },
      },
    },
    data: { concessaoAte: new Date(Date.now() + 45_000) },
  });
  if (!valida.count)
    throw new ErroCw(
      "concessao",
      "O processamento foi interrompido porque a conexão mudou.",
    );
}
