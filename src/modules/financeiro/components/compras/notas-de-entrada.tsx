"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Botao, estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";

import type {
  NotasDeEntrada as Dados,
  SituacaoFinanceiraDaNota,
} from "../../services/compras";
import { formatarDia, moedaDeCentavos, plural } from "../formatos";
import {
  LancamentoRapido,
  type DadosDoLancamentoRapido,
} from "../lancamentos/lancamento-rapido";

/**
 * NOTAS DE ENTRADA — a costura entre o Estoque e o Financeiro.
 *
 * O Estoque lança a nota; aqui ela vira conta a pagar, com um toque: o
 * lançamento rápido abre já preenchido (fornecedor, valor, número, vencimento
 * pelo prazo da pessoa) e pode ser parcelado. Uma nota tem UMA conta (ou um
 * grupo de parcelas): o vínculo é único no banco.
 */
type Nota = Dados["notas"][number];

const SITUACAO: Record<
  SituacaoFinanceiraDaNota,
  { tom: "aviso" | "info" | "ok" | "neutro"; texto: string }
> = {
  SEM_CONTA: { tom: "aviso", texto: "Sem conta a pagar" },
  ABERTA: { tom: "info", texto: "Conta em aberto" },
  PARCIAL: { tom: "info", texto: "Paga em parte" },
  PAGA: { tom: "ok", texto: "Paga" },
  CANCELADA: { tom: "neutro", texto: "Conta cancelada" },
  RESTRITA: { tom: "neutro", texto: "Conta restrita ao diretor" },
};

function resumoFinanceiro(n: Nota) {
  if (!n.resumo) return null;
  const partes = [
    n.resumo.quantidade > 1 ? `${n.resumo.quantidade} parcelas` : null,
    n.resumo.pagoCentavos > 0
      ? `pago ${moedaDeCentavos(n.resumo.pagoCentavos)}`
      : null,
    n.resumo.abertoCentavos > 0
      ? `em aberto ${moedaDeCentavos(n.resumo.abertoCentavos)}`
      : null,
    n.resumo.proxima
      ? `próxima em ${formatarDia(n.resumo.proxima.dia, "ano")}`
      : null,
  ].filter(Boolean);
  return partes.join(" · ");
}

export function NotasDeEntrada({
  dados,
  formulario,
  unidade,
}: {
  dados: Dados;
  /** `null` para quem não pode lançar. */
  formulario: DadosDoLancamentoRapido | null;
  unidade: string;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState<Nota | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; notaId: string } | null>(
    null,
  );
  const formRef = useRef<HTMLElement>(null);
  const avisoRef = useRef<HTMLParagraphElement>(null);
  const semConta = dados.notas.filter((n) => n.situacao === "SEM_CONTA");

  useEffect(() => {
    if (aberta) {
      formRef.current?.scrollIntoView({ block: "start" });
      formRef.current?.focus({ preventScroll: true });
    }
  }, [aberta]);
  useEffect(() => {
    if (aviso) avisoRef.current?.scrollIntoView({ block: "nearest" });
  }, [aviso]);

  const acao = (n: Nota) =>
    n.situacao === "SEM_CONTA" && formulario ? (
      <Botao
        tamanho="pequeno"
        className="max-md:h-11 max-md:w-full max-md:text-base"
        onClick={() => {
          setAviso(null);
          setAberta(n);
        }}
      >
        Gerar conta a pagar
      </Botao>
    ) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Notas de entrada"
        contexto={`Financeiro · ${unidade} · notas lançadas no Estoque`}
        acao={
          <Link
            href="/financeiro/lancamentos"
            className={`${estiloDeBotao("secundario")} max-md:h-11`}
          >
            Lançamentos
          </Link>
        }
      />
      <p className="text-ink-2 max-w-[80ch] text-sm">
        A compra entra no estoque; o custo só vira CMV quando a mercadoria é
        consumida. Aqui a nota vira a obrigação de pagar — e pagar não muda o
        CMV.
      </p>

      {aviso && (
        <p
          ref={avisoRef}
          role="status"
          className="bg-ok-sub text-ok scroll-mt-20 rounded-lg p-3 text-sm font-semibold"
        >
          {aviso.texto}{" "}
          <Link
            className="underline underline-offset-2"
            href={`/financeiro/compras/${aviso.notaId}`}
          >
            Ver o rastreio da compra
          </Link>
        </p>
      )}

      {aberta && formulario && (
        <section
          ref={formRef}
          tabIndex={-1}
          aria-label="Gerar conta a pagar"
          className="border-line bg-surface scroll-mt-20 rounded-xl border p-4 focus-visible:outline-none md:p-5"
        >
          <h2 className="mb-4 text-lg font-semibold">
            Conta a pagar · {aberta.fornecedor}
            {aberta.numero ? ` · NF ${aberta.numero}` : ""}
          </h2>
          <LancamentoRapido
            key={aberta.id}
            dados={formulario}
            inicial={{
              notaEntradaId: aberta.id,
              direcao: "PAGAR",
              pessoaId: aberta.sugestao.pessoaId,
              categoriaId: aberta.sugestao.categoriaId,
              descricao: `${aberta.fornecedor}${aberta.numero ? ` · NF ${aberta.numero}` : ""}`,
              valorCentavos: aberta.valorCentavos,
              vencimento: aberta.sugestao.vencimento,
              competencia: aberta.recebidaEm,
              numeroNotaFiscal: aberta.numero ?? "",
              composeDre: false,
              origem:
                aberta.sugestao.origemDoPrazo === "pessoa"
                  ? `Vencimento sugerido: recebimento em ${formatarDia(aberta.recebidaEm, "ano")} + ${plural(aberta.sugestao.prazoDias, "dia", "dias")} do prazo da pessoa.`
                  : aberta.sugestao.origemDoPrazo === "fornecedor"
                    ? `Vencimento sugerido pela condição de pagamento do fornecedor (${plural(aberta.sugestao.prazoDias, "dia", "dias")}). Não há pessoa financeira ligada a este fornecedor.`
                    : `Sem prazo cadastrado: o vencimento sugerido é o dia do recebimento (${formatarDia(aberta.recebidaEm, "ano")}). Ajuste se for a prazo.`,
            }}
            aoCancelar={() => setAberta(null)}
            aoSalvar={({ mensagem }) => {
              setAviso({ texto: mensagem, notaId: aberta.id });
              setAberta(null);
              router.refresh();
            }}
          />
        </section>
      )}

      {dados.notas.length === 0 ? (
        <Cartao>
          <Vazio
            titulo="Nenhuma nota lançada no Estoque"
            explicacao="Quando uma nota de entrada for lançada no Estoque desta unidade, ela aparece aqui para virar conta a pagar."
            acao={
              <Link
                href="/estoque/entradas"
                className={estiloDeBotao("secundario")}
              >
                Abrir as entradas do Estoque
              </Link>
            }
          />
        </Cartao>
      ) : (
        <>
          <p className="text-sm" aria-live="polite">
            {semConta.length ? (
              <span className="text-warn font-semibold">
                {plural(semConta.length, "nota", "notas")} sem conta a pagar ·{" "}
                {moedaDeCentavos(
                  semConta.reduce((s, n) => s + n.valorCentavos, 0),
                )}
              </span>
            ) : (
              <span className="text-ok font-semibold">
                Todas as notas têm conta a pagar.
              </span>
            )}
            <span className="text-ink-3">
              {" "}
              · {plural(dados.notas.length, "nota", "notas")}
              {dados.total > dados.notas.length
                ? ` (as mais recentes de ${dados.total})`
                : ""}
            </span>
          </p>

          <ul className="flex flex-col gap-2 md:hidden">
            {dados.notas.map((n) => (
              <li
                key={n.id}
                className="bg-surface border-line flex flex-col gap-2 rounded-lg border p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/financeiro/compras/${n.id}`}
                    className="text-accent min-w-0 text-base font-semibold break-words underline-offset-2 hover:underline"
                  >
                    {n.fornecedor}
                  </Link>
                  <span className="flex-none text-base font-semibold tabular-nums">
                    {moedaDeCentavos(n.valorCentavos)}
                  </span>
                </div>
                <p className="text-ink-3 text-sm tabular-nums">
                  {n.numero ? `NF ${n.numero}` : "Sem número"} · recebida em{" "}
                  {formatarDia(n.recebidaEm, "ano")}
                </p>
                <div>
                  <Etiqueta tom={SITUACAO[n.situacao].tom}>
                    {SITUACAO[n.situacao].texto}
                  </Etiqueta>
                  {resumoFinanceiro(n) && (
                    <p className="text-ink-2 mt-1 text-sm tabular-nums">
                      {resumoFinanceiro(n)}
                    </p>
                  )}
                </div>
                {acao(n)}
                <Link
                  href={`/financeiro/compras/${n.id}`}
                  className={`${estiloDeBotao("secundario")} h-11`}
                >
                  Ver rastreio
                </Link>
              </li>
            ))}
          </ul>

          <div className="border-line bg-surface hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-ink-3 text-xs">
                <tr className="border-line border-b">
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Recebida
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Fornecedor / nota
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-semibold"
                  >
                    Valor
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    Situação financeira
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {dados.notas.map((n) => (
                  <tr key={n.id} className="hover:bg-surface-2">
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">
                      {formatarDia(n.recebidaEm, "ano")}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/financeiro/compras/${n.id}`}
                        className="text-accent font-semibold underline-offset-2 hover:underline"
                      >
                        {n.fornecedor}
                      </Link>
                      <p className="text-ink-3 mt-0.5 text-xs">
                        {n.numero ? `NF ${n.numero}` : "Sem número"} ·{" "}
                        {plural(n.itens, "item", "itens")}
                        {n.local ? ` · entrou em ${n.local}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">
                      {moedaDeCentavos(n.valorCentavos)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Etiqueta tom={SITUACAO[n.situacao].tom}>
                        {SITUACAO[n.situacao].texto}
                      </Etiqueta>
                      {resumoFinanceiro(n) && (
                        <p className="text-ink-3 mt-1 text-xs tabular-nums">
                          {resumoFinanceiro(n)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-2">
                        {acao(n)}
                        <Link
                          href={`/financeiro/compras/${n.id}`}
                          className={estiloDeBotao("secundario", "pequeno")}
                        >
                          Rastreio
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
