import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { emQuantidade, emReais } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade, paraCampo } from "@/lib/numero";
import { sigla } from "@/lib/unidades";
import { PainelDeApresentacoes } from "@/modules/estoque/components/apresentacoes/painel-de-apresentacoes";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { FormularioDeTolerancia } from "@/modules/estoque/components/cadastros/formulario-de-tolerancia";
import { ParametrosDeCompra } from "@/modules/estoque/components/cadastros/parametros-de-compra";
import { EstoqueMaximo } from "@/modules/estoque/components/niveis/estoque-maximo";
import { EtiquetaDeNivel } from "@/modules/estoque/components/niveis/etiqueta-de-nivel";
import { VariacaoDePreco } from "@/modules/estoque/components/precos/variacao";
import { formatadorDaLoja } from "@/modules/estoque/schemas/datas";
import { ROTULO_MOVIMENTO } from "@/modules/estoque/schemas/movimentos";
import { descreverTolerancia } from "@/modules/estoque/schemas/tolerancia";
import { obterInsumoComApresentacoes } from "@/modules/estoque/services/apresentacoes";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";
import { listarMovimentos } from "@/modules/estoque/services/movimentos";
import { faixaDoInsumo } from "@/modules/estoque/services/niveis";
import {
  comprasDoInsumo,
  podeVerPrecos,
} from "@/modules/estoque/services/precos";
import { parametrosDeCompraDoInsumo } from "@/modules/estoque/services/sugestao-de-compra";
import { toleranciaDoInsumo } from "@/modules/estoque/services/tolerancias";

/**
 * A FICHA DO INSUMO NESTA LOJA.
 *
 * Responde na ordem em que se pergunta: está faltando? por quanto entrou? o
 * que mexeu nele? Depois vêm as regras, que se cadastram uma vez: embalagens,
 * ordem na folha, tolerância, prazo.
 *
 * O cadastro (nome, unidade, mínimo) é do Cardápio e não se edita aqui.
 */
export default async function PaginaDoInsumo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <CabecalhoDePagina titulo="Ficha do insumo" />
        <AvisoUnidade acao="Ver o saldo por lugar" />
      </div>
    );
  }

  const { id } = await params;
  const [insumo, tolerancia, compra, faixa, precos, movimentos, fuso] =
    await Promise.all([
      obterInsumoComApresentacoes(contexto, id),
      toleranciaDoInsumo(contexto, id),
      parametrosDeCompraDoInsumo(contexto, id),
      faixaDoInsumo(contexto, id),
      podeVerPrecos(contexto) ? comprasDoInsumo(contexto, id) : null,
      listarMovimentos(contexto, { insumoId: id, limite: 6 }),
      fusoDaUnidade(contexto.unidadeAtiva.id),
    ]);
  if (!insumo || !tolerancia || !faixa) notFound();

  const un = sigla(insumo.rotulo);
  const datas = formatadorDaLoja(fuso);
  // `null` num lugar é o saldo que esta pessoa não vê (a contagem dela é
  // cega), e não um zero.
  const saldos = insumo.lugares.flatMap((l) =>
    l.milesimos === null ? [] : [{ ...l, milesimos: l.milesimos }],
  );
  const total = saldos.reduce((s, l) => s + l.milesimos, 0);
  const quantia = (milesimos: number) =>
    `${formatarQuantidade(emQuantidade(milesimos))} ${un}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <Link
          href="/estoque/insumos"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para Insumos
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo={insumo.nome}
            contexto={[
              insumo.categoria,
              `medido em ${un}`,
              contexto.unidadeAtiva.nome,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </div>
      </div>

      {/* ---------------- Nesta loja ---------------- */}
      <section
        aria-labelledby="nesta-loja"
        className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="nesta-loja"
            className="text-ink text-base leading-6 font-semibold"
          >
            Nesta loja
          </h2>
          <EtiquetaDeNivel nivel={faixa.nivel} />
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {saldos.length > 0 && (
            <Medida rotulo="Disponível" valor={quantia(total)} />
          )}
          <Medida
            rotulo="Mínimo"
            valor={
              faixa.minimoMilesimos === null
                ? null
                : quantia(faixa.minimoMilesimos)
            }
          />
          <Medida
            rotulo="Máximo"
            valor={
              faixa.maximoMilesimos === null
                ? null
                : quantia(faixa.maximoMilesimos)
            }
          />
        </dl>

        {saldos.length > 1 && (
          <ul className="border-line mt-3 flex flex-col gap-1 border-t pt-3">
            {saldos.map((l) => (
              <li
                key={l.localId}
                className="text-ink-2 flex justify-between gap-4 text-sm leading-5"
              >
                <span className="min-w-0 break-words">{l.local}</span>
                <span className="flex-none tabular-nums">
                  {quantia(l.milesimos)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {pode(contexto, "estoque.lancar") && (
          <div className="border-line mt-4 border-t pt-4">
            <EstoqueMaximo
              insumoId={insumo.id}
              atual={
                faixa.maximoMilesimos === null
                  ? ""
                  : paraCampo(emQuantidade(faixa.maximoMilesimos))
              }
              unidade={un}
            />
          </div>
        )}
      </section>

      {/* ---------------- Últimas compras ---------------- */}
      {precos && (
        <section
          aria-labelledby="compras-feitas"
          className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="compras-feitas"
              className="text-ink text-base leading-6 font-semibold"
            >
              Últimas compras
            </h2>
            {precos.variacao && (
              <p className="text-ink-3 text-sm leading-5">
                <VariacaoDePreco bps={precos.variacao.bps} /> sobre a anterior
              </p>
            )}
          </div>
          {precos.compras.length === 0 ? (
            <p className="text-ink-3 mt-2 text-sm leading-5">
              Nenhuma nota lançada com este insumo.
            </p>
          ) : (
            <ul className="divide-line mt-2 divide-y">
              {precos.compras.map((c) => (
                <li key={c.notaId} className="min-w-0 py-2.5">
                  <div className="flex items-baseline justify-between gap-4">
                    <Link
                      href={`/estoque/entradas/${c.notaId}`}
                      className="text-ink hover:text-accent focus-visible:outline-accent min-w-0 rounded-sm text-sm leading-5 font-medium break-words underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-3"
                    >
                      {c.fornecedor}
                    </Link>
                    <span className="text-ink flex-none text-sm leading-5 font-semibold tabular-nums">
                      {formatarMoeda(c.custoExato / 10_000)}
                      <span className="text-ink-3 font-normal">/{un}</span>
                    </span>
                  </div>
                  <p className="text-ink-3 text-xs leading-[18px] tabular-nums">
                    {datas.diaComAno(c.recebidaEm)} · {quantia(c.milesimos)} por{" "}
                    {formatarMoeda(emReais(c.centavos))}
                    {c.numero ? ` · nota ${c.numero}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ---------------- Últimos movimentos ---------------- */}
      <section
        aria-labelledby="movimentos"
        className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
      >
        <h2
          id="movimentos"
          className="text-ink text-base leading-6 font-semibold"
        >
          Últimos movimentos
        </h2>
        {movimentos.length === 0 ? (
          <p className="text-ink-3 mt-2 text-sm leading-5">
            Nenhum movimento nesta loja.
          </p>
        ) : (
          <>
            <ul className="divide-line mt-2 divide-y">
              {movimentos.map((m) => (
                <li
                  key={m.id}
                  className="flex items-baseline justify-between gap-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-ink text-sm leading-5 font-medium">
                      {ROTULO_MOVIMENTO[m.tipo]}
                    </p>
                    <p className="text-ink-3 text-xs leading-[18px] break-words">
                      {datas.diaEHora(m.ocorridoEm)} · {m.local}
                      {m.localDestino ? ` → ${m.localDestino}` : ""}
                      {m.motivo ? ` · ${m.motivo}` : ""}
                    </p>
                  </div>
                  <span className="text-ink-2 flex-none text-sm leading-5 tabular-nums">
                    {formatarQuantidade(m.quantidade)} {un}
                  </span>
                </li>
              ))}
            </ul>
            <Link
              href={`/estoque/movimentos?insumo=${insumo.id}`}
              className="text-accent focus-visible:outline-accent mt-1 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
            >
              Todos os movimentos
            </Link>
          </>
        )}
      </section>

      <PainelDeApresentacoes
        insumo={insumo}
        podeEditar={pode(contexto, "estoque.lancar")}
      />

      {/* ---------------- Tolerância na contagem ---------------- */}
      <section
        aria-labelledby="tolerancia"
        className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
      >
        <h2
          id="tolerancia"
          className="text-ink mb-3 text-base leading-6 font-semibold"
        >
          Tolerância na contagem
        </h2>
        <FormularioDeTolerancia
          alvo={{ insumoId: insumo.id }}
          atual={tolerancia.propria}
          unidade={un}
          herdada={
            tolerancia.daCategoria
              ? `Vale a da categoria ${insumo.categoria}: ${descreverTolerancia(tolerancia.daCategoria, un)}.`
              : "Sem regra própria."
          }
          podeEditar={pode(contexto, "estoque.conferir")}
        />
        <Link
          href="/estoque/tolerancias"
          className="text-accent focus-visible:outline-accent mt-2 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Tolerâncias por categoria
        </Link>
      </section>

      {/* ---------------- Compra ---------------- */}
      <section
        aria-labelledby="compra"
        className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
      >
        <h2
          id="compra"
          className="text-ink mb-3 text-base leading-6 font-semibold"
        >
          Compra
        </h2>
        <ParametrosDeCompra
          insumoId={insumo.id}
          atual={compra}
          podeEditar={pode(contexto, "estoque.lancar")}
        />
        <Link
          href="/estoque/compras"
          className="text-accent focus-visible:outline-accent mt-2 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Sugestão de compra
        </Link>
      </section>
    </div>
  );
}

function Medida({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-3 text-xs leading-[18px]">{rotulo}</dt>
      <dd
        className={`text-base leading-6 font-semibold tabular-nums ${valor === null ? "text-ink-3" : "text-ink"}`}
      >
        {valor ?? "—"}
      </dd>
    </div>
  );
}
