"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";

import {
  nomeDoCanal,
  type MargemDoCanal,
  type TaxaDoCanal,
} from "../../schemas/canais";
import type { DadosDosCanais } from "../../services/canais";
import { enviarAoFinanceiro } from "../enviar";
import { formatarDia, moedaDeCentavos, plural } from "../formatos";

/**
 * MARGEM POR CANAL.
 *
 * Responde "quanto cada canal deixa depois da taxa dele" — e diz em voz alta
 * o que é medido e o que é suposto: a receita e a taxa são de cada canal; o
 * CMV é o do período, repartido igual (não existe CMV por canal).
 *
 * O que falta aparece como falta: canal sem taxa diz "taxa não cadastrada" e
 * oferece o cadastro ali mesmo; sem CMV, a tela para na sobra depois da taxa.
 */
const campo =
  "border-line-2 bg-surface text-ink focus-visible:outline-accent h-11 w-full min-w-0 rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 md:h-10 md:text-sm";
const rotulo = "flex min-w-0 flex-col gap-1 text-sm font-semibold";

const pct = (bps: number | null) =>
  bps === null
    ? "—"
    : `${(bps / 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
const dinheiro = (c: number | null) => (c === null ? "—" : moedaDeCentavos(c));

const SELO = {
  REAL: { tom: "ok" as const, texto: "CMV real" },
  ESTIMADO: { tom: "aviso" as const, texto: "CMV estimado" },
  INDISPONIVEL: { tom: "neutro" as const, texto: "CMV indisponível" },
};

/** "12% + R$ 1,00 por pedido" */
function regraEmTexto(t: Pick<TaxaDoCanal, "percentualBps" | "fixoCentavos">) {
  return `${pct(t.percentualBps)}${t.fixoCentavos ? ` + ${moedaDeCentavos(t.fixoCentavos)} por pedido` : ""}`;
}

function textoDaTaxa(c: MargemDoCanal) {
  if (c.taxa.situacao === "NAO_CADASTRADA") return "Taxa não cadastrada";
  if (c.taxa.situacao === "PARCIAL")
    return `Taxa incompleta: ${plural(c.taxa.vendasSemTaxa, "venda", "vendas")} antes da vigência`;
  return null;
}

export function MargemPorCanalTela({ dados }: { dados: DadosDosCanais }) {
  const router = useRouter();
  const { margem, periodo, cmv } = dados;
  const total = margem.consolidado;
  const [editando, setEditando] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const formRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (editando) {
      formRef.current?.scrollIntoView({ block: "nearest" });
      formRef.current?.focus({ preventScroll: true });
    }
  }, [editando]);
  const temCmv = margem.cmvBps !== null;
  const selo = SELO[cmv.tipo];
  // Canais com taxa cadastrada mas sem venda no período também aparecem no
  // histórico, para a regra não sumir da vista.
  const canaisDasTaxas = [...new Set(dados.taxas.map((t) => t.canal))];

  const acaoDaTaxa = (c: MargemDoCanal) =>
    dados.permissoes.editar ? (
      <Botao
        peso={c.taxa.situacao === "CADASTRADA" ? "fantasma" : "secundario"}
        tamanho="pequeno"
        className="max-md:h-11"
        onClick={() => {
          setAviso("");
          setEditando(c.canal);
        }}
      >
        {c.taxa.situacao === "CADASTRADA" ? "Alterar taxa" : "Cadastrar taxa"}
      </Botao>
    ) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Margem por canal"
        contexto={`Financeiro · ${dados.unidade} · vendas de ${formatarDia(periodo.de, "ano")} a ${formatarDia(periodo.ate, "ano")}`}
        acao={
          <Link
            href={`/financeiro/dre?de=${periodo.de}&ate=${periodo.ate}`}
            className={`${estiloDeBotao("secundario")} max-md:h-11`}
          >
            Resultado (DRE)
          </Link>
        }
      />

      <form
        method="get"
        action="/financeiro/canais"
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Vendas de
          <input
            type="date"
            name="de"
            required
            defaultValue={periodo.de}
            className={`${campo} md:w-auto`}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Até
          <input
            type="date"
            name="ate"
            required
            defaultValue={periodo.ate}
            className={`${campo} md:w-auto`}
          />
        </label>
        <button
          type="submit"
          className={`${estiloDeBotao("secundario")} max-md:h-11`}
        >
          Aplicar
        </button>
        {(periodo.de !== dados.mesAtual.de ||
          periodo.ate !== dados.mesAtual.ate) && (
          <Link
            href="/financeiro/canais"
            className="text-accent inline-flex min-h-11 items-center text-sm font-semibold underline-offset-2 hover:underline md:min-h-10"
          >
            Mês atual
          </Link>
        )}
      </form>

      <Cartao como="section" className="p-4">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Etiqueta tom={selo.tom}>{selo.texto}</Etiqueta>
          <span className="font-semibold">
            {temCmv
              ? `${pct(margem.cmvBps)} da receita de produtos, aplicado igualmente a todos os canais`
              : "Sem CMV no período: a margem para na sobra depois da taxa"}
          </span>
        </p>
        <p className="text-ink-2 mt-2 max-w-[90ch] text-sm">
          O CMV por canal não existe: as vendas não são ligadas à ficha técnica
          de cada produto. O custo de mercadoria mostrado aqui é o CMV do
          período inteiro repartido pela receita de cada canal — todo canal fica
          com o mesmo percentual. A receita e a taxa, essas sim, são de cada
          canal.
          {cmv.tipo === "ESTIMADO" &&
            " O CMV é estimado: falta contagem de parte dos itens."}
          {cmv.tipo === "INDISPONIVEL" &&
            " Para haver CMV é preciso contagem aprovada ou compra lançada no Estoque."}
        </p>
        <p className="text-ink-3 mt-2 max-w-[90ch] text-sm">
          Ainda ficam de fora: entrega, embalagem, taxa da maquininha e impostos
          sobre a venda. A margem de contribuição aqui é antes desses custos e
          antes das despesas comuns (aluguel, folha), que continuam na DRE.
        </p>
      </Cartao>

      {aviso && (
        <p
          role="status"
          className="bg-ok-sub text-ok rounded-lg p-3 text-sm font-semibold"
        >
          {aviso}
        </p>
      )}

      {editando && (
        <section
          ref={formRef}
          tabIndex={-1}
          aria-label={`Taxa do canal ${nomeDoCanal(editando)}`}
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-1 text-lg font-semibold">
            Taxa do canal · {nomeDoCanal(editando)}
          </h2>
          <FormularioDaTaxa
            key={editando}
            canal={editando}
            vigenteDesde={periodo.de}
            atual={
              margem.canais.find((c) => c.canal === editando)?.taxa.vigente ??
              null
            }
            aoCancelar={() => setEditando(null)}
            aoSalvar={(mensagem) => {
              setEditando(null);
              setAviso(mensagem);
              router.refresh();
            }}
          />
        </section>
      )}

      {margem.canais.length === 0 ? (
        <Cartao>
          <Vazio
            titulo="Nenhuma venda neste período"
            explicacao="As vendas vêm da Saipos e do PDV do Tetteo. Escolha outro período ou confira se a importação das vendas está em dia."
          />
        </Cartao>
      ) : (
        <>
          {total.canaisSemTaxa.length > 0 && (
            <p className="bg-warn-sub text-warn rounded-lg p-3 text-sm">
              <span className="font-semibold">
                {plural(
                  total.canaisSemTaxa.length,
                  "canal sem taxa cadastrada",
                  "canais sem taxa cadastrada",
                )}
                : {total.canaisSemTaxa.map(nomeDoCanal).join(", ")}.
              </span>{" "}
              Enquanto faltar, esses canais e o total não têm margem. Canal sem
              comissão (salão, balcão) se cadastra com 0%.
            </p>
          )}
          {dados.semOrigem > 0 && (
            <p className="text-ink-2 text-sm">
              {plural(
                dados.semOrigem,
                "venda veio sem origem",
                "vendas vieram sem origem",
              )}{" "}
              da Saipos e {dados.semOrigem === 1 ? "fica" : "ficam"} no canal
              “Sem origem informada”, para conferência.
            </p>
          )}

          {/* Celular: um cartão por canal. */}
          <ul className="flex flex-col gap-3 md:hidden">
            {margem.canais.map((c) => (
              <li key={c.canal}>
                <Cartao como="article" className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold">
                      {nomeDoCanal(c.canal)}
                    </h2>
                    <span className="text-base font-semibold tabular-nums">
                      {moedaDeCentavos(c.receitaCentavos)}
                    </span>
                  </div>
                  <p className="text-ink-2 text-sm tabular-nums">
                    {plural(c.vendas, "venda", "vendas")} · ticket médio{" "}
                    {dinheiro(c.ticketMedioCentavos)}
                  </p>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <div className="col-span-2">
                      <dt className="text-ink-3">Taxa do canal</dt>
                      <dd className="font-semibold tabular-nums">
                        {textoDaTaxa(c) ? (
                          <span className="text-warn">{textoDaTaxa(c)}</span>
                        ) : (
                          <>
                            {dinheiro(c.taxa.centavos)} (
                            {pct(c.taxa.efetivaBps)} da receita)
                          </>
                        )}
                      </dd>
                      {c.taxa.vigente && (
                        <dd className="text-ink-3 text-xs">
                          Regra: {regraEmTexto(c.taxa.vigente)} desde{" "}
                          {formatarDia(c.taxa.vigente.vigenteDesde, "ano")}
                        </dd>
                      )}
                    </div>
                    <div>
                      <dt className="text-ink-3">Depois da taxa</dt>
                      <dd className="font-semibold tabular-nums">
                        {dinheiro(c.depoisDaTaxaCentavos)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-3">CMV (rateado)</dt>
                      <dd className="font-semibold tabular-nums">
                        {dinheiro(c.cmvCentavos)}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-ink-3">
                        {temCmv
                          ? "Margem de contribuição"
                          : "Margem (só depois da taxa; sem CMV)"}
                      </dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {temCmv
                          ? c.margemCentavos === null
                            ? "—"
                            : `${moedaDeCentavos(c.margemCentavos)} · ${pct(c.margemBps)}`
                          : dinheiro(c.depoisDaTaxaCentavos)}
                      </dd>
                      {temCmv && c.margemPorVendaCentavos !== null && (
                        <dd className="text-ink-3 text-xs tabular-nums">
                          {moedaDeCentavos(c.margemPorVendaCentavos)} por venda
                        </dd>
                      )}
                    </div>
                  </dl>
                  {acaoDaTaxa(c)}
                </Cartao>
              </li>
            ))}
            <li>
              <Cartao
                como="article"
                className="bg-surface-2 flex flex-col gap-2 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-semibold">Todos os canais</h2>
                  <span className="text-base font-semibold tabular-nums">
                    {moedaDeCentavos(total.receitaCentavos)}
                  </span>
                </div>
                <p className="text-ink-2 text-sm tabular-nums">
                  {plural(total.vendas, "venda", "vendas")} · ticket médio{" "}
                  {dinheiro(total.ticketMedioCentavos)}
                </p>
                <p className="text-sm tabular-nums">
                  Taxas:{" "}
                  <span className="font-semibold">
                    {total.taxaCentavos === null
                      ? "falta taxa em algum canal"
                      : `${moedaDeCentavos(total.taxaCentavos)} (${pct(total.taxaEfetivaBps)})`}
                  </span>
                </p>
                <p className="text-sm tabular-nums">
                  {temCmv ? "Margem de contribuição" : "Depois da taxa"}:{" "}
                  <span className="font-semibold">
                    {temCmv
                      ? total.margemCentavos === null
                        ? "—"
                        : `${moedaDeCentavos(total.margemCentavos)} · ${pct(total.margemBps)}`
                      : dinheiro(total.depoisDaTaxaCentavos)}
                  </span>
                </p>
                <p className="text-ink-3 text-xs">
                  Soma dos valores dos canais; o percentual sai da soma.
                </p>
              </Cartao>
            </li>
          </ul>

          {/* Computador: tabela. */}
          <div className="border-line bg-surface hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Receita, taxa e margem por canal de venda
              </caption>
              <thead className="text-ink-3 text-xs whitespace-nowrap">
                <tr className="border-line border-b">
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Canal
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Receita
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Vendas
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Ticket médio
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Taxa do canal
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Depois da taxa
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    CMV (rateado)
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2.5 text-right font-semibold"
                  >
                    Margem de contribuição
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-semibold">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y whitespace-nowrap tabular-nums">
                {margem.canais.map((c) => (
                  <tr key={c.canal} className="hover:bg-surface-2 align-top">
                    <th
                      scope="row"
                      className="px-4 py-2.5 font-semibold whitespace-normal"
                    >
                      {nomeDoCanal(c.canal)}
                      {c.taxa.vigente && (
                        <span className="text-ink-3 block text-xs font-normal">
                          {regraEmTexto(c.taxa.vigente)} desde{" "}
                          {formatarDia(c.taxa.vigente.vigenteDesde, "ano")}
                        </span>
                      )}
                    </th>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {moedaDeCentavos(c.receitaCentavos)}
                    </td>
                    <td className="px-3 py-2.5 text-right">{c.vendas}</td>
                    <td className="px-3 py-2.5 text-right">
                      {dinheiro(c.ticketMedioCentavos)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {textoDaTaxa(c) ? (
                        <span className="text-warn font-semibold">
                          {textoDaTaxa(c)}
                        </span>
                      ) : (
                        <>
                          {dinheiro(c.taxa.centavos)}
                          <span className="text-ink-3 block text-xs">
                            {pct(c.taxa.efetivaBps)} da receita
                          </span>
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {dinheiro(c.depoisDaTaxaCentavos)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {dinheiro(c.cmvCentavos)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold">
                      {dinheiro(c.margemCentavos)}
                      {c.margemCentavos !== null && (
                        <span className="text-ink-3 block text-xs font-normal">
                          {pct(c.margemBps)} ·{" "}
                          {dinheiro(c.margemPorVendaCentavos)} por venda
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">{acaoDaTaxa(c)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="whitespace-nowrap tabular-nums">
                <tr className="border-line bg-surface-2 border-t font-semibold">
                  <th scope="row" className="px-4 py-2.5 whitespace-normal">
                    Todos os canais
                    <span className="text-ink-3 block text-xs font-normal">
                      soma dos valores; o percentual sai da soma
                    </span>
                  </th>
                  <td className="px-3 py-2.5 text-right">
                    {moedaDeCentavos(total.receitaCentavos)}
                  </td>
                  <td className="px-3 py-2.5 text-right">{total.vendas}</td>
                  <td className="px-3 py-2.5 text-right">
                    {dinheiro(total.ticketMedioCentavos)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {total.taxaCentavos === null ? (
                      <span className="text-warn">
                        Falta taxa em algum canal
                      </span>
                    ) : (
                      <>
                        {moedaDeCentavos(total.taxaCentavos)}
                        <span className="text-ink-3 block text-xs font-normal">
                          {pct(total.taxaEfetivaBps)} da receita
                        </span>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {dinheiro(total.depoisDaTaxaCentavos)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {dinheiro(total.cmvCentavos)}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {dinheiro(total.margemCentavos)}
                    {total.margemCentavos !== null && (
                      <span className="text-ink-3 block text-xs font-normal">
                        {pct(total.margemBps)} ·{" "}
                        {dinheiro(total.margemPorVendaCentavos)} por venda
                      </span>
                    )}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          {!temCmv && (
            <p className="text-ink-3 text-sm">
              Sem CMV no período, a coluna de margem fica em “—”: a última conta
              que dá para fazer é a sobra depois da taxa.
            </p>
          )}
        </>
      )}

      {dados.taxas.length > 0 && (
        <section aria-labelledby="taxas-cadastradas">
          <h2
            id="taxas-cadastradas"
            className="text-ink-2 mb-2 text-sm font-semibold"
          >
            Taxas cadastradas e vigências
          </h2>
          <ul className="border-line bg-surface divide-line divide-y rounded-lg border text-sm">
            {canaisDasTaxas.map((canal) => (
              <li
                key={canal}
                className="flex flex-col gap-1 p-3 md:flex-row md:items-baseline md:gap-4 md:px-4"
              >
                <span className="font-semibold md:w-48 md:flex-none">
                  {nomeDoCanal(canal)}
                </span>
                <span className="text-ink-2 tabular-nums">
                  {dados.taxas
                    .filter((t) => t.canal === canal)
                    .map(
                      (t) =>
                        `${regraEmTexto(t)} desde ${formatarDia(t.vigenteDesde, "ano")}`,
                    )
                    .join(" → ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function FormularioDaTaxa({
  canal,
  vigenteDesde,
  atual,
  aoSalvar,
  aoCancelar,
}: {
  canal: string;
  vigenteDesde: string;
  atual: TaxaDoCanal | null;
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const emVoo = useRef(false);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (emVoo.current) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    emVoo.current = true;
    setOcupado(true);
    setErro("");
    try {
      await enviarAoFinanceiro("taxas-de-canal", {
        canal,
        percentual: f.percentual,
        fixo: f.fixo ?? "",
        vigenteDesde: f.vigenteDesde,
      });
      aoSalvar(
        `Taxa de ${nomeDoCanal(canal)} salva: ${f.percentual}%${f.fixo ? ` + R$ ${f.fixo} por pedido` : ""} desde ${formatarDia(f.vigenteDesde, "ano")}.`,
      );
    } catch (falha) {
      setErro(
        falha instanceof Error ? falha.message : "Não foi possível salvar.",
      );
    } finally {
      emVoo.current = false;
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <p className="text-ink-2 text-sm">
        {atual
          ? `Hoje vale ${regraEmTexto(atual)} desde ${formatarDia(atual.vigenteDesde, "ano")}. Uma data nova cria outra vigência; a mesma data corrige a regra.`
          : "Informe a comissão que o canal cobra. Canal sem comissão: 0."}
      </p>
      <fieldset
        disabled={ocupado}
        className="grid min-w-0 gap-4 md:grid-cols-3"
      >
        <label className={rotulo}>
          Percentual sobre a venda (%)
          <input
            className={`${campo} text-right tabular-nums`}
            name="percentual"
            inputMode="decimal"
            required
            pattern="\d{1,3}([.,]\d{1,2})?"
            title="De 0 a 100, como 12 ou 12,5"
            defaultValue={
              atual ? String(atual.percentualBps / 100).replace(".", ",") : ""
            }
            placeholder="Ex.: 12 ou 23,5"
          />
        </label>
        <label className={rotulo}>
          Valor fixo por pedido (R$) — opcional
          <input
            className={`${campo} text-right tabular-nums`}
            name="fixo"
            inputMode="decimal"
            defaultValue={
              atual?.fixoCentavos
                ? (atual.fixoCentavos / 100).toFixed(2).replace(".", ",")
                : ""
            }
            placeholder="0,00"
          />
        </label>
        <label className={rotulo}>
          Vale a partir de
          <input
            className={campo}
            name="vigenteDesde"
            type="date"
            required
            defaultValue={vigenteDesde}
          />
          <span className="text-ink-3 text-xs font-normal">
            Vendas anteriores a esta data ficam com a regra antiga (ou sem
            taxa).
          </span>
        </label>
      </fieldset>
      {erro && (
        <p role="alert" className="bg-bad-sub text-bad rounded-md p-3 text-sm">
          {erro}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" disabled={ocupado} className="max-md:h-11">
          {ocupado ? "Salvando…" : "Salvar taxa"}
        </Botao>
        <Botao
          type="button"
          peso="secundario"
          disabled={ocupado}
          onClick={aoCancelar}
          className="max-md:h-11"
        >
          Cancelar
        </Botao>
      </div>
    </form>
  );
}
