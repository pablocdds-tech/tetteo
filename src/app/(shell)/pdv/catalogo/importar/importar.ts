import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import type { ProdutoExterno } from "@/lib/catalogo-externo";
import { SemPermissao } from "@/lib/erros";
import { gravarPratosNaTransacao } from "@/modules/cardapio/services/importacao";
import {
  conferirImportacao,
  gravarProdutosNaTransacao,
  prepararImportacaoNaTransacao,
} from "@/modules/pdv/services/importacao";
import { db } from "@/server/db";

/**
 * A IMPORTAÇÃO DO CARDÁPIO — Cardápio e PDV.
 *
 * Mora em `app/` porque é a única camada que enxerga os dois Apps: a ficha
 * técnica é do Cardápio, o código e os complementos são do PDV. Os dois
 * gravam na mesma transação, para nunca existir pizza sem sabores para
 * escolher.
 */
function exigirEdicao(ctx: ContextoSessao) {
  if (!pode(ctx, "cardapio.editar") || !pode(ctx, "pdv.configurar"))
    throw new SemPermissao("importar produtos para o PDV");
}

export async function conferirCardapio(
  ctx: ContextoSessao,
  externos: ProdutoExterno[],
) {
  exigirEdicao(ctx);
  return conferirImportacao(db, ctx, externos);
}

export async function importarCardapio(
  ctx: ContextoSessao,
  externos: ProdutoExterno[],
  escolhidos: { origem: string; assinatura: string }[],
) {
  exigirEdicao(ctx);
  return db.$transaction(
    async (tx) => {
      const itens = await prepararImportacaoNaTransacao(
        tx,
        ctx,
        externos,
        escolhidos,
      );
      const fichas = await gravarPratosNaTransacao(tx, ctx, itens);
      await gravarProdutosNaTransacao(
        tx,
        ctx,
        itens.map((item, i) => ({ fichaId: fichas[i], item })),
      );
      return {
        criados: itens.filter((i) => i.situacao === "NOVO").length,
        atualizados: itens.filter((i) => i.situacao === "MUDOU").length,
      };
    },
    { timeout: 30_000 },
  );
}
