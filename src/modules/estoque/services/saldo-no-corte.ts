import type { Prisma } from "@prisma/client";

import { emMilesimos } from "@/lib/exato";

/**
 * O SALDO NO INSTANTE DO CORTE.
 *
 * A loja não para enquanto alguém conta. Entre a contagem das 15h e a
 * conferência das 18h entra uma nota, saem quarenta pizzas, alguém joga fora
 * um molho. O saldo do sistema às 18h já não é o que havia às 15h — e
 * comparar a contagem das 15h com ele acusaria de sumiço tudo o que foi
 * vendido nesse meio tempo.
 *
 * O saldo esperado é o do INSTANTE QUE A CONTAGEM REPRESENTA. Como a posição
 * só guarda o número de agora, volta-se no tempo desfazendo o que aconteceu
 * depois:
 *
 *     saldo no corte = saldo de agora
 *                    + o que SAIU depois do corte      (devolve)
 *                    − o que ENTROU depois do corte    (tira)
 *
 * É uma conta que qualquer pessoa confere: a tela de Movimentos, filtrada
 * pelo período, lista exatamente as linhas usadas aqui.
 *
 * O que decide "depois do corte" é QUANDO A COISA ACONTECEU (`ocorridoEm`, e
 * `recebidaEm` na nota), não quando foi digitada. A perda de ontem lançada
 * hoje já não estava na prateleira quando a contagem foi feita — e continua
 * descontada do esperado.
 */

export type SaldoNoCorte = {
  /** Milésimos. */
  agora: number;
  noCorte: number;
  /** Quantos movimentos foram desfeitos para chegar ao corte. */
  movimentosDepois: number;
};

/**
 * @param localId  o lugar contado; `null` soma a loja inteira
 * @returns        um saldo por insumo; insumo sem posição vem com zero
 */
export async function saldosNoCorte(
  tx: Prisma.TransactionClient,
  unidadeId: string,
  localId: string | null,
  insumoIds: string[],
  corte: Date,
): Promise<Map<string, SaldoNoCorte>> {
  const saldos = new Map<string, SaldoNoCorte>(
    insumoIds.map((id) => [id, { agora: 0, noCorte: 0, movimentosDepois: 0 }]),
  );
  if (insumoIds.length === 0) return saldos;

  const posicoes = await tx.posicaoEstoque.findMany({
    where: {
      unidadeId,
      insumoId: { in: insumoIds },
      ...(localId ? { localId } : {}),
    },
    select: { insumoId: true, quantidade: true },
  });
  for (const p of posicoes) {
    const s = saldos.get(p.insumoId)!;
    const quantidade = emMilesimos(p.quantidade);
    s.agora += quantidade;
    s.noCorte += quantidade;
  }

  const desfazer = (insumoId: string, efeito: number) => {
    const s = saldos.get(insumoId);
    if (!s || efeito === 0) return;
    // O movimento somou `efeito` ao saldo; voltar no tempo é tirá-lo.
    s.noCorte -= efeito;
    s.movimentosDepois += 1;
  };

  const movimentos = await tx.movimentoEstoque.findMany({
    where: {
      unidadeId,
      insumoId: { in: insumoIds },
      ocorridoEm: { gt: corte },
      ...(localId ? { OR: [{ localId }, { localDestinoId: localId }] } : {}),
    },
    select: {
      insumoId: true,
      tipo: true,
      quantidade: true,
      localId: true,
      localDestinoId: true,
      motivo: true,
    },
  });

  for (const m of movimentos) {
    const quantidade = emMilesimos(m.quantidade);

    if (m.tipo === "TRANSFERENCIA") {
      // Na loja inteira, mudar de prateleira não muda o total.
      if (!localId) continue;
      if (m.localId === localId) desfazer(m.insumoId, -quantidade);
      if (m.localDestinoId === localId) desfazer(m.insumoId, quantidade);
      continue;
    }

    if (m.tipo === "AJUSTE") {
      // O ajuste guarda a quantidade sempre positiva; o sentido está no
      // motivo, como o fechamento da contagem sempre escreveu.
      if (m.motivo?.startsWith("Faltou")) desfazer(m.insumoId, -quantidade);
      else if (m.motivo?.startsWith("Sobrou")) desfazer(m.insumoId, quantidade);
      continue;
    }

    const entrou =
      m.tipo === "ENTRADA" ||
      m.tipo === "ESTORNO_VENDA" ||
      m.tipo === "PRODUCAO_ENTRADA";
    desfazer(m.insumoId, entrou ? quantidade : -quantidade);
  }

  // A nota não gera movimento: soma direto na posição. Quem chegou depois do
  // corte precisa sair do esperado do mesmo jeito.
  const itensDeNota = await tx.notaEntradaItem.findMany({
    where: {
      insumoId: { in: insumoIds },
      nota: {
        unidadeId,
        status: "LANCADA",
        canceladaEm: null,
        // Um dia de folga para trás: a nota guarda só a DATA de chegada, e a
        // do mesmo dia do corte é decidida logo abaixo.
        recebidaEm: { gt: new Date(corte.getTime() - 36 * 3_600_000) },
        ...(localId ? { localDestinoId: localId } : {}),
      },
    },
    select: {
      insumoId: true,
      quantidade: true,
      nota: { select: { recebidaEm: true, lancadaEm: true } },
    },
  });
  for (const i of itensDeNota) {
    if (chegouDepoisDoCorte(i.nota.recebidaEm, i.nota.lancadaEm, corte)) {
      desfazer(i.insumoId, emMilesimos(i.quantidade));
    }
  }

  return saldos;
}

/**
 * A nota chegou depois do instante do corte?
 *
 * A pergunta parece simples e não é: o formulário da nota pede só o DIA em
 * que a mercadoria chegou, não a hora. Uma nota de hoje é gravada como hoje à
 * meia-noite — "antes" de qualquer contagem de hoje, mesmo que o caminhão
 * tenha encostado às 16h e a contagem seja das 15h.
 *
 * Então, para a nota que só tem dia:
 *
 *   dia anterior ao corte   → chegou antes
 *   dia posterior ao corte  → chegou depois
 *   MESMO dia do corte      → vale a hora em que a nota foi LANÇADA. É o
 *                             melhor relógio disponível: quem recebe lança
 *                             quando a mercadoria chega.
 *
 * Nota com hora de verdade (as que nascem do recebimento de Compras) não
 * precisa de nada disso: compara-se o instante.
 */
export function chegouDepoisDoCorte(
  recebidaEm: Date,
  lancadaEm: Date | null,
  corte: Date,
) {
  const soDia =
    recebidaEm.getHours() === 0 &&
    recebidaEm.getMinutes() === 0 &&
    recebidaEm.getSeconds() === 0 &&
    recebidaEm.getMilliseconds() === 0;

  if (!soDia) return recebidaEm > corte;
  if (recebidaEm > corte) return true;

  const diaSeguinte = new Date(
    recebidaEm.getFullYear(),
    recebidaEm.getMonth(),
    recebidaEm.getDate() + 1,
  );
  if (diaSeguinte <= corte) return false;

  return (lancadaEm ?? recebidaEm) > corte;
}
