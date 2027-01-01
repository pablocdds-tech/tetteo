"use client";

import { Etiqueta } from "@/design-system/etiqueta";
import { formatarMoeda } from "@/lib/numero";

import { situacaoDoVencimento } from "../../schemas/visao-geral";
import { formatarDia } from "../formatos";

/**
 * A LISTA DE LANÇAMENTOS.
 *
 * No computador é uma tabela; abaixo de 768 px vira cartões — descrição,
 * pessoa, vencimento, valor em aberto e situação — sem rolagem para os lados.
 *
 * A situação é sempre TEXTO ("Vencido há 3 dias"), nunca só cor.
 */
export type LinhaDeLancamento = {
  id: string;
  descricao: string;
  status: string;
  direcao: string;
  diaVencimento: string;
  valorLiquido: string;
  saldo: string;
  totalPago: string;
  parcela: number | null;
  totalParcelas: number | null;
  restritoMaster: boolean;
  pessoa: { nome: string } | null;
  fornecedor: { nome: string } | null;
  categoria: { nome: string } | null;
  empresa: { nome: string } | null;
};

export function situacaoDoLancamento(
  l: Pick<LinhaDeLancamento, "status" | "diaVencimento" | "totalPago">,
  hoje: string,
): { tom: "ok" | "ruim" | "aviso" | "neutro" | "info"; texto: string } {
  if (l.status === "QUITADO") return { tom: "ok", texto: "Baixado" };
  if (l.status === "CANCELADO") return { tom: "neutro", texto: "Cancelado" };
  const s = situacaoDoVencimento(l.diaVencimento, hoje);
  return {
    tom: s.tom,
    texto: Number(l.totalPago) > 0 ? `${s.texto} · pago em parte` : s.texto,
  };
}

const quem = (l: LinhaDeLancamento) =>
  l.pessoa?.nome ?? l.fornecedor?.nome ?? null;
const parcela = (l: LinhaDeLancamento) =>
  l.parcela && l.totalParcelas ? `${l.parcela}/${l.totalParcelas}` : null;

export function ListaDeLancamentos({
  lancamentos,
  hoje,
  selecionadoId,
  aoAbrir,
  compacta = false,
}: {
  /** Com o detalhe aberto ao lado: só as colunas que decidem. */
  compacta?: boolean;
  lancamentos: LinhaDeLancamento[];
  hoje: string;
  selecionadoId: string | null;
  aoAbrir: (id: string) => void;
}) {
  if (!lancamentos.length) return null;
  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {lancamentos.map((l) => {
          const s = situacaoDoLancamento(l, hoje);
          const p = parcela(l);
          return (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => aoAbrir(l.id)}
                aria-current={selecionadoId === l.id ? "true" : undefined}
                className={`bg-surface focus-visible:outline-accent flex w-full flex-col gap-1.5 rounded-lg border p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  selecionadoId === l.id ? "border-accent" : "border-line"
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-base leading-6 font-semibold break-words">
                    {l.descricao}
                    {p && (
                      <span className="text-ink-3 font-normal tabular-nums">
                        {" "}
                        · {p}
                      </span>
                    )}
                  </span>
                  <span
                    className={`flex-none text-base leading-6 font-semibold tabular-nums ${l.status === "CANCELADO" ? "text-ink-3 line-through" : ""}`}
                  >
                    {formatarMoeda(
                      l.status === "ABERTO" ? l.saldo : l.valorLiquido,
                    )}
                  </span>
                </span>
                <span className="text-ink-3 text-sm leading-5 break-words">
                  {quem(l) ?? "Sem pessoa"} ·{" "}
                  {l.direcao === "PAGAR" ? "a pagar" : "a receber"}
                  {l.restritoMaster ? " · restrito" : ""}
                </span>
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-ink-2 text-sm tabular-nums">
                    Vence {formatarDia(l.diaVencimento, "ano")}
                  </span>
                  <Etiqueta tom={s.tom}>{s.texto}</Etiqueta>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="border-line bg-surface hidden overflow-x-auto rounded-lg border md:block">
        <table className="w-full text-left text-sm">
          <thead className="text-ink-3 text-xs">
            <tr className="border-line border-b">
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Vencimento
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Descrição / pessoa
              </th>
              <th
                scope="col"
                className={`px-4 py-2.5 font-semibold ${compacta ? "hidden" : "max-lg:hidden"}`}
              >
                Categoria
              </th>
              <th
                scope="col"
                className={`px-4 py-2.5 text-right font-semibold ${compacta ? "hidden" : ""}`}
              >
                Valor
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-semibold">
                Em aberto
              </th>
              <th scope="col" className="px-4 py-2.5 font-semibold">
                Situação
              </th>
            </tr>
          </thead>
          <tbody className="divide-line divide-y">
            {lancamentos.map((l) => {
              const s = situacaoDoLancamento(l, hoje);
              const p = parcela(l);
              return (
                <tr
                  key={l.id}
                  className={
                    selecionadoId === l.id
                      ? "bg-accent-sub/60"
                      : "hover:bg-surface-2"
                  }
                >
                  <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                    {formatarDia(l.diaVencimento, "ano")}
                  </td>
                  <td className="min-w-[200px] px-4 py-2.5">
                    <button
                      type="button"
                      className="text-accent focus-visible:outline-accent rounded-sm text-left font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      aria-current={selecionadoId === l.id ? "true" : undefined}
                      onClick={() => aoAbrir(l.id)}
                    >
                      {l.descricao}
                      {p && <span className="tabular-nums"> · {p}</span>}
                    </button>
                    <p className="text-ink-3 mt-0.5 text-xs">
                      {quem(l) ?? "Sem pessoa"} ·{" "}
                      {l.direcao === "PAGAR" ? "a pagar" : "a receber"} ·{" "}
                      {l.empresa?.nome ?? "sem empresa"}
                      {l.restritoMaster ? " · restrito" : ""}
                    </p>
                  </td>
                  <td
                    className={`px-4 py-2.5 ${compacta ? "hidden" : "max-lg:hidden"}`}
                  >
                    {l.categoria?.nome ?? (
                      <span className="text-warn">Sem categoria</span>
                    )}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right whitespace-nowrap tabular-nums ${compacta ? "hidden" : ""}`}
                  >
                    {formatarMoeda(l.valorLiquido)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                    {l.status === "ABERTO" ? formatarMoeda(l.saldo) : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Etiqueta tom={s.tom}>{s.texto}</Etiqueta>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
