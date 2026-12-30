/**
 * DRE por centro de custo — o DRE já conhecido, respeitando o rateio.
 *
 * O DRE consolidado continua igual: o rateio não tira nem acrescenta
 * dinheiro, só distribui. Quando se filtra por centro, porém, uma despesa
 * rateada aparece só pela fatia daquele centro: R$ 100 em 60/40 soma R$ 60
 * no filtro "Cozinha" e R$ 40 no filtro "Salão" — e R$ 100 no consolidado.
 *
 * Função pura, sem banco. A matemática da divisão vem de [rateio.ts]
 * (centavos inteiros, primeiros recebem o resto). Daqui saem somente dois
 * cuidados:
 *
 *  1. Lançamentos antigos de uma regra depois desativada CONTINUAM sendo
 *     distribuídos pela mesma regra. A regra inativa não aparece para
 *     NOVAS atribuições, mas apagar o histórico também apagaria o motivo
 *     pelo qual o resultado de março foi aquele.
 *
 *  2. Lançamentos sem rateio (centro único ou sem centro nenhum) seguem
 *     intactos. O rateio é uma DIMENSÃO a mais — nunca uma reescrita da
 *     regra atual.
 */

import { montarDre, type Dre, type MovimentoDre } from "./dre";
import { ratearCentavos } from "./rateio";

/**
 * O que o DRE por centro precisa saber de cada lançamento. O rateio é
 * opcional: na ausência, caímos no centro único ou em "sem centro".
 *
 * `valor` é em REAIS (float com 2 casas), como no DRE já existente, e
 * `ratearCentavos` trabalha em centavos inteiros — a conversão acontece
 * aqui e fica isolada.
 */
export type LancamentoComRateio = {
  valor: number;
  categoria: MovimentoDre["categoria"];
  centroCustoId: string | null;
  regraRateio: {
    linhas: {
      centroCustoId: string;
      pontosBase: number;
      ordem: number;
    }[];
  } | null;
};

export type MovimentoPorCentro = MovimentoDre & {
  /** `null` quando o lançamento não aponta para nenhum centro e não tem regra. */
  centroCustoId: string | null;
};

const CENTAVO = 100;

/**
 * Expande um lançamento em um ou mais movimentos, um por centro envolvido.
 *
 * - Com regra: devolve N movimentos (um por linha da regra), já com a
 *   fatia em reais. Centavos somam exatamente o valor original.
 * - Com centro único: um movimento com o valor inteiro naquele centro.
 * - Sem centro e sem regra: um movimento com `centroCustoId: null` —
 *   este aparece no consolidado e some em qualquer filtro por centro.
 *
 * O sinal do valor é preservado (estorno continua sendo estorno em cada
 * fatia).
 */
export function expandirPorCentro(
  l: LancamentoComRateio,
): MovimentoPorCentro[] {
  if (l.regraRateio && l.regraRateio.linhas.length > 0) {
    const centavos = Math.round(l.valor * CENTAVO);
    // Ordena as linhas por `ordem` para o rateio ser determinístico, do
    // mesmo jeito que o cadastro da regra garante.
    const linhas = [...l.regraRateio.linhas].sort((a, b) => a.ordem - b.ordem);
    const fatias = ratearCentavos(centavos, linhas);
    return fatias.map((f) => ({
      valor: f.centavos / CENTAVO,
      categoria: l.categoria,
      centroCustoId: f.centroCustoId,
    }));
  }
  return [
    {
      valor: l.valor,
      categoria: l.categoria,
      centroCustoId: l.centroCustoId,
    },
  ];
}

/**
 * Aplica um filtro por centro: só os movimentos daquele centro
 * permanecem. Os que não têm centro ficam DE FORA — um lançamento sem
 * destino identificado não é da cozinha nem do salão, e contar como de
 * nenhum protege o valor do centro de inflar silenciosamente.
 */
export function filtrarPorCentro(
  movimentos: MovimentoPorCentro[],
  centroCustoId: string,
): MovimentoPorCentro[] {
  return movimentos.filter((m) => m.centroCustoId === centroCustoId);
}

/**
 * Monta o DRE já considerando o rateio. Opcionalmente filtra por centro.
 *
 * Sem filtro, o total do DRE é idêntico ao que seria sem conhecer o
 * rateio — porque o rateio distribui, não cria nem destrói.
 *
 * Com filtro, aparece só a fatia daquele centro + os lançamentos que
 * têm o centro como centro único (o rateio e o centro único somam no
 * mesmo bucket, naturalmente).
 */
export function montarDrePorCentro(
  lancamentos: LancamentoComRateio[],
  cmv: number,
  opcoes: { centroCustoId?: string | null } = {},
): Dre {
  const expandidos = lancamentos.flatMap(expandirPorCentro);
  const filtrados = opcoes.centroCustoId
    ? filtrarPorCentro(expandidos, opcoes.centroCustoId)
    : expandidos;
  // `montarDre` só olha `valor` e `categoria` — o `centroCustoId` extra
  // é ignorado sem incomodar, e isso evita duplicar a lógica das linhas,
  // dos percentuais e do CMV ignorado.
  return montarDre(filtrados, cmv);
}

/**
 * O total consolidado agrupado por centro, para a tela montar uma
 * linha por centro sem precisar rodar o DRE várias vezes. Centros com
 * zero no período somem da lista; "sem centro" aparece como `null`.
 */
export function totaisPorCentro(
  lancamentos: LancamentoComRateio[],
): { centroCustoId: string | null; valor: number }[] {
  const porCentro = new Map<string | null, number>();
  for (const l of lancamentos) {
    for (const m of expandirPorCentro(l)) {
      porCentro.set(
        m.centroCustoId,
        Math.round(
          ((porCentro.get(m.centroCustoId) ?? 0) + m.valor) * CENTAVO,
        ) / CENTAVO,
      );
    }
  }
  return [...porCentro.entries()]
    .filter(([, v]) => v !== 0)
    .map(([centroCustoId, valor]) => ({ centroCustoId, valor }));
}
