import Link from "next/link";

import { Etiqueta } from "@/design-system/etiqueta";
import { percentualDe, pontosPercentuais } from "@/lib/exato";
import { formatarMoeda } from "@/lib/numero";
import type { PeriodoDoPainel } from "@/server/cmv";

/**
 * O CMV DENTRO DO FINANCEIRO.
 *
 * O número é o mesmo do painel do Estoque — vem da mesma função. Aqui ele
 * aparece resumido, com o link para a conta completa. Sem dado, a tela diz
 * "indisponível" e nunca 0%.
 */

const moeda = (centavos: number) => formatarMoeda(centavos / 100);

export function CartaoDeCmv({
  titulo,
  periodo,
  href,
  receitaDaDre,
}: {
  titulo: string;
  periodo: PeriodoDoPainel;
  /**
   * A receita bruta que a DRE somou dos lançamentos, em centavos. O CMV usa
   * as VENDAS registradas; quando as duas discordam, a tela diz — é sinal de
   * venda ainda não lançada no financeiro, ou lançada sem competência.
   */
  receitaDaDre?: number;
  /** Só para quem também vê o Estoque; sem isso, o cartão não vira link. */
  href?: string;
}) {
  const { apuracao, indicador, receita } = periodo;
  const tipo = apuracao.tipo;
  const acima = indicador.desvioBps !== null && indicador.desvioBps > 0;

  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ink text-sm leading-5 font-semibold">{titulo}</h2>
        <Etiqueta
          tom={
            tipo === "REAL" ? "ok" : tipo === "ESTIMADO" ? "aviso" : "neutro"
          }
        >
          {tipo === "REAL"
            ? "Real"
            : tipo === "ESTIMADO"
              ? "Estimado"
              : "Indisponível"}
        </Etiqueta>
      </div>

      {indicador.percentualBps === null ? (
        <p className="text-ink-2 mt-2 text-sm leading-5">
          {apuracao.cmv === null
            ? "CMV indisponível — faltam dados para apuração."
            : `${moeda(apuracao.cmv)} de consumo, sem receita registrada no período para calcular o percentual.`}
        </p>
      ) : (
        <>
          <p
            className={`mt-1 text-[28px] leading-9 font-semibold tracking-tight tabular-nums ${
              acima ? "text-bad" : "text-ok"
            }`}
          >
            {percentualDe(indicador.percentualBps)}%
          </p>
          <p className="text-ink-2 text-sm leading-5 tabular-nums">
            {moeda(apuracao.cmv ?? 0)} sobre {moeda(receita.centavos ?? 0)} ·
            meta {percentualDe(indicador.metaBps)}% ·{" "}
            <strong className={acima ? "text-bad" : "text-ok"}>
              {acima ? "acima" : "dentro"} da meta (
              {pontosPercentuais(indicador.desvioBps ?? 0)} p.p.)
            </strong>
          </p>
          {indicador.impactoAcimaDaMeta !== null &&
            indicador.impactoAcimaDaMeta > 0 && (
              <p className="text-ink-2 mt-1 text-sm leading-5">
                {moeda(indicador.impactoAcimaDaMeta)} acima do que a meta
                permitiria.
              </p>
            )}
        </>
      )}

      {receitaDaDre !== undefined &&
        receita.centavos !== null &&
        Math.abs(receitaDaDre - receita.centavos) * 20 >
          Math.max(receitaDaDre, receita.centavos) && (
          <p className="border-warn/30 bg-warn-sub text-ink mt-3 rounded-lg border px-3 py-2 text-sm leading-5">
            As vendas registradas no período somam{" "}
            <strong className="tabular-nums">{moeda(receita.centavos)}</strong>;
            a receita lançada no financeiro, acima, soma{" "}
            <strong className="tabular-nums">{moeda(receitaDaDre)}</strong>. O
            percentual do CMV usa as vendas. Uma diferença pequena é esperada
            (taxa de entrega e de serviço ficam fora da base do CMV); desse
            tamanho, indica venda ainda não lançada ou sem competência — e o
            lucro bruto desta tela fica distorcido.
          </p>
        )}

      <p className="text-ink-3 mt-2 text-xs leading-[18px]">
        Calculado pelo Estoque (inventário, compras recebidas e vendas). Compra
        paga não é custo: o custo é o que foi consumido.
      </p>
      {href && (
        <Link
          href={href}
          className="text-accent mt-1 inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
        >
          Ver a conta e a origem
        </Link>
      )}
    </section>
  );
}
