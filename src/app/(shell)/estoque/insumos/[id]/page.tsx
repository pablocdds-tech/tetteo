import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";
import { PainelDeApresentacoes } from "@/modules/estoque/components/apresentacoes/painel-de-apresentacoes";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { FormularioDeTolerancia } from "@/modules/estoque/components/cadastros/formulario-de-tolerancia";
import { ParametrosDeCompra } from "@/modules/estoque/components/cadastros/parametros-de-compra";
import { descreverTolerancia } from "@/modules/estoque/schemas/tolerancia";
import { obterInsumoComApresentacoes } from "@/modules/estoque/services/apresentacoes";
import { parametrosDeCompraDoInsumo } from "@/modules/estoque/services/sugestao-de-compra";
import { toleranciaDoInsumo } from "@/modules/estoque/services/tolerancias";

/**
 * COMO ESTE INSUMO É CONTADO — as apresentações e a ordem na folha.
 *
 * O cadastro do insumo (nome, unidade, custo) é do Cardápio. Aqui mora só o
 * que é do Estoque: em que embalagens ele chega e é contado, e em que ponto
 * do caminho de cada lugar ele aparece.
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
        <CabecalhoDePagina titulo="Como este insumo é contado" />
        <AvisoUnidade acao="Ver o saldo por lugar" />
      </div>
    );
  }

  const { id } = await params;
  const [insumo, tolerancia, compra] = await Promise.all([
    obterInsumoComApresentacoes(contexto, id),
    toleranciaDoInsumo(contexto, id),
    parametrosDeCompraDoInsumo(contexto, id),
  ]);
  if (!insumo || !tolerancia) notFound();

  const un = sigla(insumo.rotulo);
  const total = insumo.lugares.reduce((s, l) => s + l.milesimos, 0);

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
              insumo.lugares.length > 0
                ? `${formatarQuantidade(total / 1000)} ${un} em ${contexto.unidadeAtiva.nome}`
                : `sem saldo em ${contexto.unidadeAtiva.nome}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        </div>
      </div>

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
          className="text-ink text-base leading-6 font-semibold"
        >
          Tolerância na contagem
        </h2>
        <p className="text-ink-2 mt-1 mb-3 text-sm leading-5">
          Até quanto a contagem deste insumo pode diferir do sistema sem pedir
          justificativa. A regra do insumo passa na frente da regra da
          categoria, que passa na frente da regra da contagem.
        </p>
        <FormularioDeTolerancia
          alvo={{ insumoId: insumo.id }}
          atual={tolerancia.propria}
          unidade={un}
          herdada={
            tolerancia.daCategoria
              ? `Vale a da categoria ${insumo.categoria}: ${descreverTolerancia(tolerancia.daCategoria, un)}.`
              : "Vale a tolerância da contagem ou da rotina, quando houver."
          }
          podeEditar={pode(contexto, "estoque.conferir")}
        />
        <Link
          href="/estoque/tolerancias"
          className="text-accent focus-visible:outline-accent mt-2 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Ver as tolerâncias por categoria
        </Link>
      </section>

      {/* ---------------- Compra ---------------- */}
      <section
        aria-labelledby="compra"
        className="border-line bg-surface min-w-0 rounded-xl border p-4 md:p-5"
      >
        <h2 id="compra" className="text-ink text-base leading-6 font-semibold">
          Compra
        </h2>
        <p className="text-ink-2 mt-1 mb-3 text-sm leading-5">
          O que a sugestão de compra usa para este insumo em{" "}
          {contexto.unidadeAtiva.nome}.
        </p>
        <ParametrosDeCompra
          insumoId={insumo.id}
          atual={compra}
          podeEditar={pode(contexto, "estoque.lancar")}
        />
        <Link
          href="/estoque/compras"
          className="text-accent focus-visible:outline-accent mt-2 inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Ver a sugestão de compra
        </Link>
      </section>
    </div>
  );
}
