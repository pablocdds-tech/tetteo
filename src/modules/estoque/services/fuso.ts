import { cache } from "react";

import { db } from "@/server/db";

/**
 * O fuso em que a loja lê o relógio.
 *
 * Toda hora que o Estoque mostra — "contado às 10:05", "aprovada em 31/12
 * 18:40" — sai por aqui. Sem isso cada tela formatava do seu jeito, e a mesma
 * contagem aparecia às 22:25 na folha e à 01:25 do dia seguinte na lista: uma
 * no fuso da loja, a outra no do servidor.
 *
 * Vale o fuso da configuração de CMV, quando alguém já a gravou; senão, o da
 * unidade. `cache` do React: uma consulta por requisição, não uma por tela.
 */
export const fusoDaUnidade = cache(async (unidadeId: string) => {
  const [configuracao, unidade] = await Promise.all([
    db.configuracaoDeCmv.findUnique({
      where: { unidadeId },
      select: { fuso: true },
    }),
    db.unidade.findUnique({
      where: { id: unidadeId },
      select: { fusoHorario: true },
    }),
  ]);
  return configuracao?.fuso ?? unidade?.fusoHorario ?? "America/Fortaleza";
});
