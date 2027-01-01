"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  cancelarVendaDoPedidoCanceladoOd,
  encerrarAvisoDoPedidoOd,
  recusarPedidoOd,
  responderCancelamentoPedidoOd,
  tentarDeNovoPedidoOd,
} from "@/app/api/opendelivery/_costura/equipe";
import { CODIGOS_DE_CANCELAMENTO_OD } from "@/connectors/opendelivery/andamento";
import { ErroOd } from "@/connectors/opendelivery/config";
import { obterContexto } from "@/core/sessao/contexto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import type { RespostaOnline } from "@/modules/pdv/online/resposta";
import { ErroPdv } from "@/modules/pdv/schemas/erro";

/**
 * AS DECISÕES DA EQUIPE SOBRE PEDIDOS DE APLICATIVO.
 *
 * Só recusa conhecida vira mensagem; o resto sobe e a tela não afirma nada.
 * A permissão e a unidade são conferidas na costura, com a sessão de quem clicou.
 */
async function executar(
  operacao: (ctx: ContextoSessao) => Promise<void>,
): Promise<RespostaOnline<true>> {
  const ctx = await obterContexto();
  if (!ctx)
    return { erro: "Sua sessão expirou. Entre novamente para continuar." };
  try {
    await operacao(ctx);
  } catch (erro) {
    if (
      erro instanceof ErroOd ||
      erro instanceof ErroPdv ||
      erro instanceof ExigeUnidade ||
      erro instanceof SemPermissao
    )
      return { erro: erro.message };
    if (erro instanceof z.ZodError)
      return { erro: "Confira os dados informados e tente de novo." };
    throw erro;
  }
  // Fora do try: falha ao atualizar a tela não desfaz o que já foi gravado.
  revalidatePath("/pdv", "layout");
  return { valor: true };
}

const id = z.string().uuid();
const destino = z.enum(["DEVOLVER", "PERDA"]).default("PERDA");
const motivo = z.string().trim().min(3).max(200);

export async function tentarDeNovoAcao(pedidoId: unknown) {
  return executar((ctx) => tentarDeNovoPedidoOd(ctx, id.parse(pedidoId)));
}

export async function recusarAcao(
  pedidoId: unknown,
  razao: unknown,
  codigo: unknown,
) {
  return executar((ctx) =>
    recusarPedidoOd(
      ctx,
      id.parse(pedidoId),
      motivo.parse(razao),
      z.enum(CODIGOS_DE_CANCELAMENTO_OD).parse(codigo),
    ),
  );
}

export async function responderCancelamentoAcao(
  pedidoId: unknown,
  aceitar: unknown,
  opcoes?: unknown,
) {
  return executar((ctx) => {
    const lidas = z
      .object({ motivo: motivo.optional(), destino })
      .parse(opcoes ?? {});
    return responderCancelamentoPedidoOd(
      ctx,
      id.parse(pedidoId),
      z.boolean().parse(aceitar),
      lidas,
    );
  });
}

export async function cancelarVendaDoPedidoCanceladoAcao(
  pedidoId: unknown,
  destinoDoEstoque?: unknown,
) {
  return executar((ctx) =>
    cancelarVendaDoPedidoCanceladoOd(
      ctx,
      id.parse(pedidoId),
      destino.parse(destinoDoEstoque),
    ),
  );
}

export async function encerrarAvisoAcao(pedidoId: unknown) {
  return executar((ctx) => encerrarAvisoDoPedidoOd(ctx, id.parse(pedidoId)));
}
