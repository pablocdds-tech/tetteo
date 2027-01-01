import Link from "next/link";

import { Etiqueta } from "@/design-system/etiqueta";
import { percentualDe, pontosPercentuais } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import type {
  Achado,
  Diagnostico,
  PeriodoDoPainel,
  PontoDoHistorico,
  SituacaoDoCmv,
  TipoDeCmv,
} from "@/server/cmv";

/**
 * OS QUADROS DO CMV.
 *
 * Só desenham. Nenhum número é calculado aqui: tudo chega pronto de
 * `server/cmv`, em centavos e pontos-base, e estes componentes escolhem a cor
 * e a frase. É o que garante que a tela do Estoque e a do Financeiro não
 * possam discordar — não há conta para divergir.
 *
 * Quatro regras de desenho valem em todos:
 *   · ausência de dado é "—" com o motivo, nunca "0%";
 *   · a tela mostra o número e o estado; a conta, a origem e o detalhe do
 *     diagnóstico ficam recolhidos num `<details>`, para quem quer conferir;
 *   · REAL, ESTIMADO e INDISPONÍVEL aparecem por extenso, ao lado do número;
 *   · o estado tem cor E palavra — verde "dentro da meta", âmbar "atenção",
 *     vermelho "acima da meta", cinza "sem dado".
 */

const moeda = (centavos: number) => formatarMoeda(centavos / 100);

/**
 * Só a primeira frase de um texto que vem pronto do servidor. O motivo
 * completo continua no dado; a tela mostra uma linha.
 */
export function primeiraFrase(texto: string): string {
  const fim = texto.indexOf(". ");
  return fim === -1 ? texto : texto.slice(0, fim + 1);
}

export const ROTULO_DO_TIPO: Record<TipoDeCmv, string> = {
  REAL: "Real",
  ESTIMADO: "Estimado",
  INDISPONIVEL: "Indisponível",
};

const TOM_DO_TIPO: Record<TipoDeCmv, "ok" | "aviso" | "neutro"> = {
  REAL: "ok",
  ESTIMADO: "aviso",
  INDISPONIVEL: "neutro",
};

const SITUACAO: Record<SituacaoDoCmv, { texto: string; cor: string }> = {
  DENTRO: { texto: "Dentro da meta", cor: "text-ok" },
  ATENCAO: { texto: "Pouco acima da meta", cor: "text-warn" },
  ACIMA: { texto: "Acima da meta", cor: "text-bad" },
  SEM_DADO: { texto: "Sem dado", cor: "text-ink-3" },
};

/** O número principal de um período. */
export function CartaoDoCmv({
  titulo,
  periodo,
  href,
  destaque = false,
}: {
  titulo: string;
  periodo: PeriodoDoPainel;
  /** Para onde o cartão leva: o detalhe deste período. */
  href?: string;
  destaque?: boolean;
}) {
  const { indicador, apuracao, receita, fechamento } = periodo;
  const situacao = SITUACAO[indicador.situacao];
  const indisponivel = apuracao.tipo === "INDISPONIVEL";

  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-ink-2 text-sm leading-5 font-semibold">
            {titulo}
          </h2>
          <p className="text-ink-3 text-xs leading-[18px]">
            {periodo.periodo.rotulo}
            {fechamento.situacao === "EM_ANDAMENTO" && " · em andamento"}
            {fechamento.situacao === "FECHADA" && " · fechada"}
            {fechamento.situacao === "REABERTA" && " · reaberta"}
          </p>
        </div>
        <Etiqueta tom={TOM_DO_TIPO[apuracao.tipo]}>
          {ROTULO_DO_TIPO[apuracao.tipo]}
        </Etiqueta>
      </div>

      {indisponivel ? (
        <div className="mt-2">
          <p className="text-ink-3 text-[28px] leading-[34px] font-semibold">
            —
          </p>
          <ul className="text-ink-2 mt-1 flex flex-col gap-1 text-sm leading-5">
            {apuracao.faltas.map((f) => (
              <li key={f.codigo}>
                {f.texto}{" "}
                <Link
                  href={f.acao.rota}
                  className="text-accent font-semibold underline underline-offset-2"
                >
                  {f.acao.rotulo}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          <p
            className={`mt-2 font-semibold tracking-tight tabular-nums ${
              destaque ? "text-[34px] leading-10" : "text-[28px] leading-[34px]"
            } ${indicador.percentualBps === null ? "text-ink-3" : situacao.cor}`}
          >
            {indicador.percentualBps === null
              ? "—"
              : `${percentualDe(indicador.percentualBps)}%`}
          </p>
          <p className={`text-sm leading-5 font-semibold ${situacao.cor}`}>
            {indicador.percentualBps === null
              ? receita.centavos === null
                ? "Sem venda no período"
                : "Sem percentual"
              : situacao.texto}
          </p>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            <Par
              rotulo="Consumo"
              valor={apuracao.cmv === null ? "—" : moeda(apuracao.cmv)}
            />
            <Par
              rotulo="Receita"
              valor={receita.centavos === null ? "—" : moeda(receita.centavos)}
            />
            <Par rotulo="Meta" valor={`${percentualDe(indicador.metaBps)}%`} />
            <Par
              rotulo="Desvio"
              valor={
                indicador.desvioBps === null
                  ? "—"
                  : `${pontosPercentuais(indicador.desvioBps)} p.p.`
              }
            />
          </dl>

          {indicador.impactoAcimaDaMeta !== null &&
            indicador.impactoAcimaDaMeta > 0 && (
              <p className="text-ink mt-3 text-sm leading-5">
                <strong className="font-semibold tabular-nums">
                  {moeda(indicador.impactoAcimaDaMeta)}
                </strong>{" "}
                acima da meta
              </p>
            )}

          {apuracao.tipo === "ESTIMADO" && (
            <p className="text-ink-2 mt-3 text-sm leading-5">
              {apuracao.coberturaBps === null || apuracao.coberturaBps === 0
                ? "Sem contagem: consumo igual às compras"
                : apuracao.consumoEstimado === 0
                  ? `${apuracao.itens.semContagem} ${apuracao.itens.semContagem === 1 ? "item" : "itens"} sem contagem`
                  : `${percentualDe(apuracao.coberturaBps, 0)}% medido por contagem`}
            </p>
          )}
          {fechamento.recalculadoCentavos !== null && (
            <p className="text-warn mt-3 text-sm leading-5">
              Recalculado hoje: {moeda(fechamento.recalculadoCentavos)}
            </p>
          )}
        </>
      )}

      {href && (
        <Link
          href={href}
          className="text-accent mt-3 inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
        >
          Ver a conta
        </Link>
      )}
    </section>
  );
}

function Par({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd className="text-ink text-base leading-6 font-semibold tabular-nums">
        {valor}
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * As doze semanas, com a meta.
 *
 * Barras em HTML, sem biblioteca. A altura é proporcional ao percentual numa
 * escala que sempre inclui a meta; a linha tracejada é a meta. Semana sem
 * percentual aparece vazia, com o motivo na tabela abaixo — que é também a
 * alternativa textual do gráfico.
 *
 * `consolidadoBps` é o CMV das semanas completas somando valor a valor (a
 * divisão dos totais, não a média dos percentuais); aparece no canto do quadro.
 */
export function HistoricoDoCmv({
  pontos,
  metaBps,
  consolidadoBps = null,
}: {
  pontos: PontoDoHistorico[];
  metaBps: number;
  consolidadoBps?: number | null;
}) {
  const maior = Math.max(metaBps, ...pontos.map((p) => p.percentualBps ?? 0));
  const teto = Math.ceil((maior * 1.15) / 500) * 500 || 5000;
  const altura = (bps: number) => `${Math.max(2, (bps / teto) * 100)}%`;
  const comDado = pontos.filter((p) => p.percentualBps !== null).length;

  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-ink text-base leading-6 font-semibold">
          Últimas 12 semanas
        </h2>
        {consolidadoBps !== null && (
          <p className="text-ink-2 text-sm leading-5">
            No acumulado{" "}
            <strong className="text-ink font-semibold tabular-nums">
              {percentualDe(consolidadoBps)}%
            </strong>
          </p>
        )}
      </div>

      {comDado === 0 ? (
        <p className="text-ink-2 mt-4 text-sm leading-5">
          Nenhuma semana com CMV e receita ainda.
        </p>
      ) : (
        <div
          className="relative mt-4 h-44"
          role="img"
          aria-label={`CMV das últimas 12 semanas. ${pontos
            .filter((p) => p.percentualBps !== null)
            .map((p) => `${p.rotulo}: ${percentualDe(p.percentualBps!)}%`)
            .join("; ")}.`}
        >
          <div
            aria-hidden
            className="border-ink-3 absolute right-0 left-0 border-t border-dashed"
            style={{ bottom: altura(metaBps) }}
          />
          <div className="absolute inset-0 flex items-end gap-1 md:gap-2">
            {pontos.map((p) => {
              const acima =
                p.percentualBps !== null && p.percentualBps > metaBps;
              return (
                <div
                  key={p.primeiroDia}
                  className="flex h-full min-w-0 flex-1 flex-col justify-end"
                  title={
                    p.percentualBps === null
                      ? `${p.rotulo}: sem dado`
                      : `${p.rotulo}: ${percentualDe(p.percentualBps)}% (${ROTULO_DO_TIPO[p.tipo]})`
                  }
                >
                  {p.percentualBps !== null && (
                    <div
                      className={`w-full rounded-t-sm ${
                        acima ? "bg-bad" : "bg-ok"
                      } ${p.tipo === "ESTIMADO" ? "opacity-50" : ""}`}
                      style={{ height: altura(p.percentualBps) }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {comDado > 0 && (
        <p className="text-ink-3 mt-2 text-xs leading-[18px]">
          Tracejado: meta de {percentualDe(metaBps)}% · barra clara: estimado
        </p>
      )}

      <details className="mt-2">
        <summary className="text-accent min-h-11 cursor-pointer text-sm leading-[44px] font-semibold">
          Ver os números
        </summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm leading-5">
            <thead>
              <tr className="text-ink-3 border-line border-b text-left text-xs">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Semana
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  CMV
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Receita
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  %
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Apuração
                </th>
              </tr>
            </thead>
            <tbody>
              {pontos.map((p) => (
                <tr
                  key={p.primeiroDia}
                  className="border-line border-b last:border-b-0"
                >
                  <th
                    scope="row"
                    className="text-ink py-2 pr-3 text-left font-medium"
                  >
                    <Link
                      href={`/estoque/cmv?semana=${p.primeiroDia}`}
                      className="underline underline-offset-2"
                    >
                      {p.rotulo}
                    </Link>
                  </th>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {p.cmv === null ? "—" : moeda(p.cmv)}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {p.receita === null ? "—" : moeda(p.receita)}
                  </td>
                  <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                    {p.percentualBps === null
                      ? "—"
                      : `${percentualDe(p.percentualBps)}%`}
                  </td>
                  <td className="text-ink-2 py-2">
                    {ROTULO_DO_TIPO[p.tipo]}
                    {p.situacao === "FECHADA" && " · fechada"}
                    {p.situacao === "EM_ANDAMENTO" && " · em andamento"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------

/**
 * A conta inteira de um período, com a origem de cada parcela.
 *
 * Fica recolhida: a memória de cálculo é obrigatória, mas quem abre a tela quer
 * o número, não a conta. Um toque em "Ver a conta" mostra tudo.
 */
export function MemoriaDeCalculo({
  periodo,
  dataHora,
}: {
  periodo: PeriodoDoPainel;
  dataHora: Intl.DateTimeFormat;
}) {
  const a = periodo.apuracao;
  const r = periodo.receita;
  const i = periodo.indicador;
  if (a.tipo === "INDISPONIVEL") return null;

  const linha = (
    rotulo: string,
    centavos: number,
    sinal: "" | "+" | "−" = "",
  ) => (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-ink-2 min-w-0 text-sm leading-5">
        {sinal && <span className="text-ink-3 mr-1">{sinal}</span>}
        {rotulo}
      </dt>
      <dd className="text-ink flex-none text-sm leading-5 tabular-nums">
        {moeda(centavos)}
      </dd>
    </div>
  );

  return (
    <details className="border-line bg-surface group min-w-0 rounded-xl border px-4 md:px-5">
      <summary className="text-ink flex min-h-12 cursor-pointer items-center justify-between gap-3 text-base leading-6 font-semibold">
        Ver a conta
        <span
          aria-hidden
          className="text-ink-3 text-sm transition-transform duration-150 group-open:rotate-180"
        >
          ▾
        </span>
      </summary>
      <p className="text-ink-2 text-sm leading-5">{a.metodo}</p>

      <dl className="mt-3">
        {linha("Estoque inicial", a.estoqueInicial)}
        {linha("Compras recebidas", a.compras, "+")}
        {a.devolucoes > 0 &&
          linha("Devoluções ao fornecedor", a.devolucoes, "−")}
        {linha("Estoque final", a.estoqueFinal, "−")}
        <div className="border-line mt-1 flex items-baseline justify-between gap-4 border-t pt-2">
          <dt className="text-ink text-sm leading-5 font-semibold">
            = Consumo medido
          </dt>
          <dd className="text-ink text-sm leading-5 font-semibold tabular-nums">
            {moeda(a.consumoMedido)}
          </dd>
        </div>
        {a.consumoEstimado > 0 &&
          linha(
            `Consumo suposto (${a.itens.semContagem} ${a.itens.semContagem === 1 ? "item" : "itens"} sem contagem)`,
            a.consumoEstimado,
            "+",
          )}
        {a.foraDoCmv.embalagens > 0 &&
          linha("Embalagens (fora do CMV)", a.foraDoCmv.embalagens, "−")}
        {a.foraDoCmv.consumoInterno > 0 &&
          linha(
            "Consumo interno (fora do CMV)",
            a.foraDoCmv.consumoInterno,
            "−",
          )}
        {a.foraDoCmv.doacoes > 0 &&
          linha("Doações e cortesias (fora do CMV)", a.foraDoCmv.doacoes, "−")}
        <div className="border-line-2 mt-1 flex items-baseline justify-between gap-4 border-t pt-2">
          <dt className="text-ink text-base leading-6 font-semibold">= CMV</dt>
          <dd className="text-ink text-[20px] leading-7 font-semibold tabular-nums">
            {a.cmv === null ? "—" : moeda(a.cmv)}
          </dd>
        </div>
      </dl>

      <dl className="border-line mt-4 border-t pt-3">
        <div className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="text-ink-2 min-w-0 text-sm leading-5">
            Receita do período
            <span className="text-ink-3 block text-xs leading-[18px]">
              {r.centavos === null
                ? "Nenhuma venda registrada."
                : `${r.vendas} ${r.vendas === 1 ? "venda" : "vendas"} · ${
                    r.base === "PRODUTOS"
                      ? "sem entrega e serviço"
                      : "total da venda"
                  }${r.porOrigem.length > 0 ? ` · ${r.porOrigem.map((o) => `${o.origem === "SAIPOS" ? "Saipos" : "PDV Tetteo"} ${moeda(o.centavos)}`).join(" + ")}` : ""}${r.canceladas > 0 ? ` · ${r.canceladas} canceladas de fora` : ""}`}
            </span>
          </dt>
          <dd className="text-ink flex-none text-sm leading-5 tabular-nums">
            {r.centavos === null ? "—" : moeda(r.centavos)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="text-ink text-sm leading-5 font-semibold">
            CMV ÷ receita
          </dt>
          <dd className="text-ink text-base leading-6 font-semibold tabular-nums">
            {i.percentualBps === null
              ? "—"
              : `${percentualDe(i.percentualBps, 2)}%`}
          </dd>
        </div>
      </dl>

      {(a.saidas.perdas +
        a.saidas.quebras +
        a.saidas.consumoInterno +
        a.saidas.doacoes >
        0 ||
        periodo.ajustes.faltas + periodo.ajustes.sobras > 0) && (
        <div className="border-line mt-4 border-t pt-3">
          <h3 className="text-ink text-sm leading-5 font-semibold">
            Já dentro do consumo
          </h3>
          <dl className="mt-1">
            {a.saidas.perdas > 0 && linha("Perdas", a.saidas.perdas)}
            {a.saidas.quebras > 0 && linha("Quebras", a.saidas.quebras)}
            {a.saidas.consumoInterno > 0 &&
              linha("Consumo interno", a.saidas.consumoInterno)}
            {a.saidas.doacoes > 0 &&
              linha("Doações e cortesias", a.saidas.doacoes)}
            {periodo.ajustes.faltas > 0 &&
              linha("Faltas achadas nas contagens", periodo.ajustes.faltas)}
            {periodo.ajustes.sobras > 0 &&
              linha("Sobras achadas nas contagens", periodo.ajustes.sobras)}
          </dl>
        </div>
      )}

      <div className="border-line mt-4 border-t pt-3 pb-4">
        <h3 className="text-ink text-sm leading-5 font-semibold">Origem</h3>
        <Origem
          titulo="Inventário inicial"
          vazio="Sem contagem aprovada."
          itens={periodo.inventarioInicial.contagens.map((c) => ({
            href: `/estoque/contagens/${c.id}`,
            texto: `${c.local ?? "Loja inteira"} · ${dataHora.format(new Date(c.referencia))}`,
          }))}
        />
        <Origem
          titulo="Inventário final"
          vazio="Sem contagem aprovada."
          itens={periodo.inventarioFinal.contagens.map((c) => ({
            href: `/estoque/contagens/${c.id}`,
            texto: `${c.local ?? "Loja inteira"} · ${dataHora.format(new Date(c.referencia))}`,
          }))}
        />
        <Origem
          titulo="Notas de entrada"
          vazio="Nenhuma nota no período."
          itens={periodo.notas.slice(0, 12).map((n) => ({
            href: `/estoque/entradas/${n.id}`,
            texto: `${n.fornecedor}${n.numero ? ` · nº ${n.numero}` : ""} · ${n.dia.slice(8, 10)}/${n.dia.slice(5, 7)} · ${moeda(n.centavos)}`,
          }))}
          resto={Math.max(0, periodo.notas.length - 12)}
        />
      </div>
    </details>
  );
}

function Origem({
  titulo,
  itens,
  vazio,
  resto = 0,
}: {
  titulo: string;
  itens: { href: string; texto: string }[];
  vazio: string;
  resto?: number;
}) {
  return (
    <div className="mt-2">
      <p className="text-ink-3 text-xs leading-[18px] font-semibold">
        {titulo}
      </p>
      {itens.length === 0 ? (
        <p className="text-ink-2 text-sm leading-5">{vazio}</p>
      ) : (
        <ul className="flex flex-col">
          {itens.map((i) => (
            <li key={i.href}>
              <Link
                href={i.href}
                className="text-accent inline-flex min-h-11 items-center text-sm leading-5 underline underline-offset-2"
              >
                {i.texto}
              </Link>
            </li>
          ))}
          {resto > 0 && (
            <li className="text-ink-3 text-sm leading-5">e mais {resto}.</li>
          )}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

const GRAU: Record<
  Achado["grau"],
  { rotulo: string; tom: "ok" | "aviso" | "neutro" }
> = {
  FATO: { rotulo: "Fato", tom: "ok" },
  INDICIO: { rotulo: "Indício", tom: "aviso" },
  HIPOTESE: { rotulo: "Hipótese", tom: "neutro" },
};

/**
 * Por que o CMV mudou — com o grau de certeza de cada coisa.
 *
 * Cada achado é uma linha (título, valor e grau); a explicação e a ação ficam
 * dentro dela, recolhidas.
 */
export function DiagnosticoDoCmv({
  diagnostico,
  titulo,
}: {
  diagnostico: Diagnostico;
  titulo: string;
}) {
  const d = diagnostico;
  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
      <h2 className="text-ink text-base leading-6 font-semibold">{titulo}</h2>

      {d.comparavel && d.variacaoBps !== null ? (
        <p className="text-ink-2 mt-1 text-sm leading-5">
          <strong className="text-ink font-semibold tabular-nums">
            {pontosPercentuais(d.variacaoBps)} p.p.
          </strong>{" "}
          sobre o período anterior
          {d.variacaoCentavos !== null && d.variacaoCentavos !== 0 && (
            <>
              {" "}
              · {moeda(Math.abs(d.variacaoCentavos))}{" "}
              {d.variacaoCentavos > 0 ? "a mais" : "a menos"}
            </>
          )}
        </p>
      ) : (
        <p className="text-ink-2 mt-1 text-sm leading-5">
          Sem período anterior para comparar.
        </p>
      )}

      {d.achados.length === 0 ? (
        <p className="text-ink-2 mt-3 text-sm leading-5">
          Nada registrado explica a variação.
        </p>
      ) : (
        <ul className="divide-line mt-2 divide-y">
          {d.achados.map((a, i) => (
            <li key={i}>
              <details>
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <span className="text-ink min-w-0 flex-1 basis-56 text-sm leading-5 font-medium">
                    {a.titulo}
                  </span>
                  <span className="flex flex-none items-center gap-2">
                    {a.impactoCentavos !== null && a.impactoCentavos !== 0 && (
                      <span className="text-ink text-sm leading-5 font-semibold tabular-nums">
                        {a.impactoCentavos > 0 ? "+" : "−"}
                        {moeda(Math.abs(a.impactoCentavos))}
                      </span>
                    )}
                    <Etiqueta tom={GRAU[a.grau].tom}>
                      {GRAU[a.grau].rotulo}
                    </Etiqueta>
                  </span>
                </summary>
                <div className="flex flex-col gap-1 pb-3">
                  <p className="text-ink-2 text-sm leading-5">{a.detalhe}</p>
                  {a.acao && (
                    <Link
                      href={a.acao.rota}
                      className="text-accent inline-flex min-h-11 items-center self-start text-sm leading-5 font-semibold underline underline-offset-2"
                    >
                      {a.acao.rotulo}
                    </Link>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}

      {d.residualCentavos !== null &&
        d.variacaoCentavos !== null &&
        d.variacaoCentavos !== 0 && (
          <p className="border-line text-ink-2 mt-2 flex items-baseline justify-between gap-3 border-t pt-3 text-sm leading-5">
            Sem explicação nos dados
            <strong className="text-ink font-semibold tabular-nums">
              {moeda(Math.abs(d.residualCentavos))}
            </strong>
          </p>
        )}
    </section>
  );
}

// ---------------------------------------------------------------------------

/** Onde o custo está: por categoria e por item. */
export function OndeOCustoEsta({ periodo }: { periodo: PeriodoDoPainel }) {
  const a = periodo.apuracao;
  if (a.tipo === "INDISPONIVEL" || a.linhas.length === 0) return null;
  const maiores = a.linhas.slice(0, 10);

  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
      <h2 className="text-ink text-base leading-6 font-semibold">
        Onde o custo está
      </h2>

      <h3 className="text-ink-2 mt-3 text-sm leading-5 font-semibold">
        Por categoria
      </h3>
      <ul className="mt-2 flex flex-col gap-2">
        {a.categorias.slice(0, 8).map((c) => (
          <li key={c.categoria}>
            <div className="flex items-baseline justify-between gap-3 text-sm leading-5">
              <span className="text-ink min-w-0 truncate">
                {c.categoria}
                {c.temEstimativa && (
                  <span className="text-ink-3"> · estimado</span>
                )}
              </span>
              <span className="text-ink flex-none tabular-nums">
                {moeda(c.consumo)}
                {c.participacaoBps !== null && (
                  <span className="text-ink-3">
                    {" "}
                    · {percentualDe(c.participacaoBps, 0)}%
                  </span>
                )}
              </span>
            </div>
            <div
              className="bg-surface-3 mt-1 h-1.5 overflow-hidden rounded-full"
              aria-hidden
            >
              <div
                className="bg-accent h-full rounded-full"
                style={{
                  width: `${Math.min(100, (c.participacaoBps ?? 0) / 100)}%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>

      <h3 className="text-ink-2 mt-5 text-sm leading-5 font-semibold">
        Maiores itens
      </h3>
      <ul className="divide-line mt-1 divide-y">
        {maiores.map((l) => (
          <li
            key={l.insumoId}
            className="flex items-baseline justify-between gap-3 py-2"
          >
            <span className="min-w-0">
              <Link
                href={`/estoque/movimentos?insumo=${l.insumoId}`}
                className="text-ink text-sm leading-5 font-medium underline underline-offset-2"
              >
                {l.nome}
              </Link>
              <span className="text-ink-3 block text-xs leading-[18px]">
                {l.situacao === "MEDIDO"
                  ? `${formatarQuantidade((l.consumoMilesimos ?? 0) / 1000)} ${l.unidade.toLowerCase()}`
                  : "sem contagem"}
                {l.negativo && " · consumo negativo"}
              </span>
            </span>
            <span className="text-ink flex-none text-sm leading-5 font-semibold tabular-nums">
              {moeda(l.consumoCentavos)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Real ao lado do teórico — ou por que o teórico não existe. */
export function RealContraTeorico({ periodo }: { periodo: PeriodoDoPainel }) {
  const t = periodo.teorico;
  const real = periodo.indicador.percentualBps;
  return (
    <section className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-ink text-base leading-6 font-semibold">
          Real × teórico
        </h2>
        {t.percentualBps === null && (
          <Etiqueta tom="neutro">{ROTULO_DO_TIPO.INDISPONIVEL}</Etiqueta>
        )}
      </div>
      {t.percentualBps === null ? (
        <p className="text-ink-2 mt-2 text-sm leading-5">
          {primeiraFrase(t.motivo ?? "")}
        </p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Par rotulo="Teórico" valor={`${percentualDe(t.percentualBps)}%`} />
            <Par
              rotulo={ROTULO_DO_TIPO[periodo.apuracao.tipo]}
              valor={real === null ? "—" : `${percentualDe(real)}%`}
            />
            <Par
              rotulo="Diferença"
              valor={
                real === null
                  ? "—"
                  : `${pontosPercentuais(real - t.percentualBps)} p.p.`
              }
            />
          </dl>
          <p className="text-ink-3 mt-3 text-xs leading-[18px]">
            Teórico cobre{" "}
            {t.coberturaBps === null
              ? "parte"
              : `${percentualDe(t.coberturaBps, 0)}%`}{" "}
            da receita
          </p>
        </>
      )}
    </section>
  );
}
