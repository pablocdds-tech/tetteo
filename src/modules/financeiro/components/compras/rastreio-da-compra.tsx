import Link from "next/link";

import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

import { situacaoDoVencimento } from "../../schemas/visao-geral";
import type { RastreioDaCompra as Dados } from "../../services/compras";
import { formatarDia, moedaDeCentavos, plural } from "../formatos";

/**
 * O RASTREIO DE UMA COMPRA — do documento ao pagamento, somente leitura.
 *
 * Documento → produtos e custos → onde entrou no estoque → parcelas → baixas
 * → quem lançou → histórico. Cada parte leva ao lugar onde ela se edita: a
 * nota no Estoque, cada conta nos Lançamentos.
 */
const SITUACAO = {
  SEM_CONTA: { tom: "aviso", texto: "Sem conta a pagar" },
  ABERTA: { tom: "info", texto: "Conta em aberto" },
  PARCIAL: { tom: "info", texto: "Paga em parte" },
  PAGA: { tom: "ok", texto: "Paga" },
  CANCELADA: { tom: "neutro", texto: "Conta cancelada" },
  RESTRITA: { tom: "neutro", texto: "Conta restrita ao diretor" },
} as const;

export function RastreioDaCompra({ dados }: { dados: Dados }) {
  const { nota, resumo } = dados;
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: dados.fuso,
  });
  const s = SITUACAO[dados.situacao];
  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <Link
        href="/financeiro/compras"
        className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center self-start text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 md:min-h-8"
      >
        ← Notas de entrada
      </Link>
      <CabecalhoDePagina
        titulo={`${nota.fornecedor}${nota.numero ? ` · NF ${nota.numero}` : ""}`}
        contexto={
          <>
            Rastreio da compra · recebida em{" "}
            {formatarDia(nota.recebidaEm, "ano")}
            {nota.status === "CANCELADA" ? " · nota cancelada no Estoque" : ""}
          </>
        }
        acao={
          <Link
            href={`/estoque/entradas/${nota.id}`}
            className={`${estiloDeBotao("secundario")} max-md:h-11`}
          >
            Abrir a nota no Estoque
          </Link>
        }
      />
      <p className="text-ink-2 bg-info-sub max-w-[90ch] rounded-md px-3 py-2 text-sm">
        A compra entra no estoque; o custo só vira CMV quando a mercadoria é
        consumida. Pagar esta nota muda o caixa, não o CMV.
      </p>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Cartao como="section">
            <TituloDeSecao>Documento</TituloDeSecao>
            <dl className="grid gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <Dado rotulo="Fornecedor">
                {nota.fornecedor}
                {nota.documento && (
                  <span className="text-ink-3 block text-xs">
                    {nota.documento}
                  </span>
                )}
              </Dado>
              <Dado rotulo="Número / série">
                {nota.numero ?? "Sem número"}
                {nota.serie ? ` / ${nota.serie}` : ""}
              </Dado>
              <Dado rotulo="Emitida em">
                {formatarDia(nota.emitidaEm, "ano")}
              </Dado>
              <Dado rotulo="Recebida em">
                {formatarDia(nota.recebidaEm, "ano")}
              </Dado>
              <Dado rotulo="Valor da nota">
                <span className="text-base font-semibold tabular-nums">
                  {moedaDeCentavos(nota.valorCentavos)}
                </span>
              </Dado>
              <Dado rotulo="Entrou no estoque em">
                {nota.local ?? "Lugar não informado"}
              </Dado>
              <Dado rotulo="Lançada no Estoque">
                {nota.lancadaEm
                  ? dataHora.format(nota.lancadaEm)
                  : "Ainda não lançada"}
              </Dado>
              <Dado rotulo="Quem lançou">
                {nota.registradaPor ?? "Não registrado"}
              </Dado>
              {nota.observacao && (
                <div className="sm:col-span-2 lg:col-span-4">
                  <Dado rotulo="Observação">{nota.observacao}</Dado>
                </div>
              )}
            </dl>
          </Cartao>

          <Cartao como="section">
            <TituloDeSecao
              apoio={`${plural(dados.itens.length, "produto", "produtos")} · custo por unidade-base`}
            >
              Produtos, quantidades e custos
            </TituloDeSecao>
            {dados.itens.length === 0 ? (
              <p className="text-ink-3 p-4 text-sm">Esta nota não tem itens.</p>
            ) : (
              <>
                <ul className="divide-line divide-y md:hidden">
                  {dados.itens.map((i) => (
                    <li
                      key={i.id}
                      className="flex flex-col gap-0.5 px-4 py-2.5"
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-base font-semibold break-words">
                          {i.insumo}
                        </span>
                        <span className="flex-none font-semibold tabular-nums">
                          {moedaDeCentavos(i.valorCentavos)}
                        </span>
                      </span>
                      <span className="text-ink-3 text-sm tabular-nums">
                        {formatarQuantidade(i.quantidade)} {sigla(i.unidade)}
                        {i.embalagem
                          ? ` (${formatarQuantidade(i.quantidadeNota)} × ${i.embalagem})`
                          : ""}{" "}
                        · {formatarMoeda(i.valorUnitario)}/{sigla(i.unidade)}
                      </span>
                    </li>
                  ))}
                </ul>
                <table className="hidden w-full text-left text-sm md:table">
                  <thead className="text-ink-3 text-xs">
                    <tr className="border-line border-b">
                      <th scope="col" className="px-4 py-2 font-semibold">
                        Produto
                      </th>
                      <th scope="col" className="px-4 py-2 font-semibold">
                        Na nota
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-semibold"
                      >
                        Entrou no estoque
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-semibold"
                      >
                        Custo unitário
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-semibold"
                      >
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-line divide-y">
                    {dados.itens.map((i) => (
                      <tr key={i.id}>
                        <th scope="row" className="px-4 py-2 font-semibold">
                          {i.insumo}
                        </th>
                        <td className="text-ink-2 px-4 py-2 tabular-nums">
                          {formatarQuantidade(i.quantidadeNota)}{" "}
                          {i.embalagem ? `× ${i.embalagem}` : sigla(i.unidade)}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatarQuantidade(i.quantidade)} {sigla(i.unidade)}
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatarMoeda(i.valorUnitario)}/{sigla(i.unidade)}
                        </td>
                        <td className="px-4 py-2 text-right font-semibold tabular-nums">
                          {moedaDeCentavos(i.valorCentavos)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </Cartao>

          <Cartao como="section">
            <TituloDeSecao
              acao={<Etiqueta tom={s.tom}>{s.texto}</Etiqueta>}
              apoio={
                resumo
                  ? `Total ${moedaDeCentavos(resumo.totalCentavos)} · pago ${moedaDeCentavos(resumo.pagoCentavos)} · em aberto ${moedaDeCentavos(resumo.abertoCentavos)}`
                  : undefined
              }
            >
              Conta a pagar e parcelas
            </TituloDeSecao>
            {dados.situacao === "SEM_CONTA" && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <p className="text-ink-2">
                  Esta nota ainda não virou conta a pagar.
                </p>
                <Link
                  href="/financeiro/compras"
                  className={`${estiloDeBotao("primario")} max-md:h-11`}
                >
                  Gerar em Notas de entrada
                </Link>
              </div>
            )}
            {dados.situacao === "RESTRITA" && (
              <p className="text-ink-3 p-4 text-sm">
                A conta desta nota é restrita ao diretor.
              </p>
            )}
            {resumo &&
              resumo.totalCentavos !== nota.valorCentavos &&
              resumo.canceladas < resumo.quantidade && (
                <p className="text-warn border-line border-b px-4 py-2 text-sm font-semibold">
                  A conta soma {moedaDeCentavos(resumo.totalCentavos)} e a nota{" "}
                  {moedaDeCentavos(nota.valorCentavos)}: diferença de{" "}
                  {moedaDeCentavos(
                    Math.abs(resumo.totalCentavos - nota.valorCentavos),
                  )}
                  .
                </p>
              )}
            {dados.contas.length > 0 && (
              <ul className="divide-line divide-y">
                {dados.contas.map((c) => {
                  const venc = situacaoDoVencimento(c.dia, dados.hoje);
                  const aberto = c.liquidoCentavos - c.pagoCentavos;
                  return (
                    <li key={c.id}>
                      <Link
                        href={`/financeiro/lancamentos/${c.id}`}
                        className="hover:bg-surface-2 focus-visible:outline-accent flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
                      >
                        <span className="min-w-0">
                          <span className="text-accent font-semibold tabular-nums">
                            {c.parcela && c.totalParcelas
                              ? `Parcela ${c.parcela}/${c.totalParcelas}`
                              : "Conta única"}{" "}
                            · vence {formatarDia(c.dia, "ano")}
                          </span>
                          <span className="text-ink-3 block text-xs">
                            {c.empresa ?? "sem empresa"} ·{" "}
                            {c.categoria ?? "sem categoria"}
                            {c.competencia
                              ? ` · competência ${formatarDia(c.competencia, "ano")}`
                              : ""}
                            {c.criadaPor ? ` · criada por ${c.criadaPor}` : ""}
                          </span>
                        </span>
                        <span className="flex flex-none items-center gap-3">
                          <Etiqueta
                            tom={
                              c.status === "QUITADO"
                                ? "ok"
                                : c.status === "CANCELADO"
                                  ? "neutro"
                                  : venc.tom
                            }
                          >
                            {c.status === "QUITADO"
                              ? "Baixada"
                              : c.status === "CANCELADO"
                                ? "Cancelada"
                                : c.pagoCentavos > 0
                                  ? `Faltam ${moedaDeCentavos(aberto)}`
                                  : venc.texto}
                          </Etiqueta>
                          <span className="font-semibold tabular-nums">
                            {moedaDeCentavos(c.liquidoCentavos)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Cartao>

          <Cartao como="section">
            <TituloDeSecao apoio="Data, conta usada e valor">
              Baixas
            </TituloDeSecao>
            {dados.baixas.length === 0 ? (
              <p className="text-ink-3 p-4 text-sm">
                Nenhum pagamento registrado.
              </p>
            ) : (
              <ul className="divide-line divide-y">
                {dados.baixas.map((b) => (
                  <li
                    key={b.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm"
                  >
                    <span className="min-w-0">
                      <span
                        className={`font-semibold tabular-nums ${b.estornadaEm ? "text-ink-3 line-through" : ""}`}
                      >
                        {formatarDia(b.dia, "ano")} · {b.conta}
                      </span>
                      <span className="text-ink-3 block text-xs">
                        {b.parcela ? `Parcela ${b.parcela} · ` : ""}
                        {b.tipoPagamento} ·{" "}
                        {b.origem === "inter"
                          ? "conciliada pelo Inter"
                          : b.origem === "pdv"
                            ? "PDV"
                            : "manual"}
                        {b.por ? ` · por ${b.por}` : ""}
                        {b.estornadaEm
                          ? ` · ESTORNADA em ${dataHora.format(b.estornadaEm)}${b.estornadaPor ? ` por ${b.estornadaPor}` : ""}`
                          : ""}
                      </span>
                    </span>
                    <span
                      className={`ml-auto font-semibold tabular-nums ${b.estornadaEm ? "text-ink-3 line-through" : ""}`}
                    >
                      {moedaDeCentavos(b.centavos)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </div>

        <Cartao como="section" className="self-start">
          <TituloDeSecao apoio="Do mais antigo ao mais recente">
            Histórico
          </TituloDeSecao>
          <ol className="divide-line divide-y">
            {dados.historico.map((h, i) => (
              <li key={i} className="px-4 py-2.5 text-sm">
                <p>{h.texto}</p>
                <p className="text-ink-3 text-xs tabular-nums">
                  {dataHora.format(h.quando)}
                  {h.quem ? ` · ${h.quem}` : ""}
                </p>
              </li>
            ))}
          </ol>
        </Cartao>
      </div>
    </div>
  );
}

function Dado({
  rotulo,
  children,
}: {
  rotulo: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3 text-xs">{rotulo}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}
