import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { SemPermissao } from "@/lib/erros";

export type PratoImportado = {
  /** Nulo cria a ficha; preenchido atualiza só o preço da que existe. */
  fichaId: string | null;
  nome: string;
  categoria: string;
  precoCentavos: number;
};

/**
 * Cria ou atualiza as fichas dos produtos importados, na transação de quem
 * chama: a ficha e a configuração do PDV entram juntas ou não entram.
 *
 * A ficha nasce sem ingredientes. Numa que já existe, só o preço muda — nome,
 * categoria e receita são de quem editou no Tetteo.
 */
export async function gravarPratosNaTransacao(
  tx: Prisma.TransactionClient,
  ctx: ContextoSessao,
  pratos: PratoImportado[],
): Promise<string[]> {
  if (!pode(ctx, "cardapio.editar"))
    throw new SemPermissao("cadastrar fichas técnicas");
  const organizacaoId = ctx.organizacao.id;
  const auditar = (
    entidadeId: string,
    acao: "CRIOU" | "ALTEROU",
    antes: Prisma.InputJsonValue | undefined,
    depois: Prisma.InputJsonValue,
  ) =>
    tx.auditoria.create({
      data: {
        organizacaoId,
        unidadeId: ctx.unidadeAtiva?.id ?? null,
        usuarioId: ctx.usuario.id,
        entidade: "FichaTecnica",
        entidadeId,
        acao,
        valoresAntes: antes,
        valoresDepois: depois,
      },
    });
  const ids: string[] = [];
  for (const prato of pratos) {
    const precoVenda = new Prisma.Decimal(prato.precoCentavos).div(100);
    if (!prato.fichaId) {
      const ficha = await tx.fichaTecnica.create({
        data: {
          organizacaoId,
          nome: prato.nome,
          categoria: prato.categoria || null,
          tipo: "PRATO",
          precoVenda,
          criadoPorId: ctx.usuario.id,
          atualizadoPorId: ctx.usuario.id,
        },
      });
      await auditar(ficha.id, "CRIOU", undefined, {
        nome: ficha.nome,
        precoVenda: precoVenda.toString(),
        importado: true,
      });
      ids.push(ficha.id);
      continue;
    }
    const antes = await tx.fichaTecnica.findFirstOrThrow({
      where: {
        id: prato.fichaId,
        organizacaoId,
        tipo: "PRATO",
        excluidoEm: null,
      },
    });
    if (!antes.precoVenda?.equals(precoVenda)) {
      await tx.fichaTecnica.update({
        where: { id: antes.id },
        data: { precoVenda, atualizadoPorId: ctx.usuario.id },
      });
      await auditar(
        antes.id,
        "ALTEROU",
        { precoVenda: antes.precoVenda?.toString() ?? null },
        { precoVenda: precoVenda.toString(), importado: true },
      );
    }
    ids.push(antes.id);
  }
  return ids;
}
