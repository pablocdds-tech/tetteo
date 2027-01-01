import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Etiqueta } from "@/design-system/etiqueta";
import { sigla } from "@/lib/unidades";
import { FormularioDeTolerancia } from "@/modules/estoque/components/cadastros/formulario-de-tolerancia";
import { descreverTolerancia } from "@/modules/estoque/schemas/tolerancia";
import { listarTolerancias } from "@/modules/estoque/services/tolerancias";

/**
 * TOLERÂNCIAS DE CONTAGEM — por categoria, e a lista dos insumos que têm a
 * sua.
 *
 * A ordem de quem manda: insumo > categoria > contagem/rotina. A regra mais
 * específica vale inteira. A tolerância por insumo se edita na ficha dele;
 * aqui ficam as categorias, que é onde uma regra só resolve trinta produtos.
 */
export default async function PaginaDeTolerancias() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  const { categorias, insumos } = await listarTolerancias(contexto);
  const podeEditar = pode(contexto, "estoque.conferir");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <Link
          href="/estoque/contagens"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para Contagens
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Tolerâncias de contagem"
            contexto="Até quanto a contagem pode diferir do sistema sem pedir justificativa. Vale a regra do insumo; sem ela, a da categoria; sem ela, a da contagem ou da rotina."
          />
        </div>
      </div>

      {!podeEditar && (
        <p className="border-line bg-surface-2 text-ink-2 rounded-xl border px-4 py-3 text-sm leading-5">
          Você pode ver as tolerâncias. Mudar exige a permissão de conferir
          contagens.
        </p>
      )}

      <section aria-labelledby="por-categoria" className="min-w-0">
        <h2
          id="por-categoria"
          className="text-ink text-base leading-6 font-semibold"
        >
          Por categoria
        </h2>
        {categorias.length === 0 ? (
          <p className="border-line bg-surface text-ink-2 mt-2 rounded-xl border px-4 py-4 text-sm leading-5">
            Nenhum insumo tem categoria no cadastro. A categoria é definida no
            cadastro do insumo.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {categorias.map((c) => (
              <li
                key={c.categoria}
                className="border-line bg-surface min-w-0 rounded-xl border p-4"
              >
                <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="text-ink text-base leading-6 font-semibold">
                    {c.categoria}
                  </h3>
                  <span className="text-ink-3 text-sm leading-5 tabular-nums">
                    {c.insumos} {c.insumos === 1 ? "insumo" : "insumos"}
                  </span>
                  <Etiqueta tom={c.tolerancia ? "acento" : "neutro"}>
                    {c.tolerancia ? "Com regra própria" : "Sem regra própria"}
                  </Etiqueta>
                </div>
                <FormularioDeTolerancia
                  alvo={{ categoria: c.categoria }}
                  atual={c.tolerancia}
                  unidade={null}
                  herdada="Os insumos desta categoria seguem a tolerância da contagem ou da rotina."
                  podeEditar={podeEditar}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="por-insumo" className="min-w-0">
        <h2
          id="por-insumo"
          className="text-ink text-base leading-6 font-semibold"
        >
          Insumos com regra própria
        </h2>
        <p className="text-ink-2 mt-1 text-sm leading-5">
          A tolerância de um insumo se cadastra na ficha dele, em Insumos.
        </p>
        {insumos.length === 0 ? (
          <p className="border-line bg-surface text-ink-2 mt-2 rounded-xl border px-4 py-4 text-sm leading-5">
            Nenhum insumo tem tolerância própria.
          </p>
        ) : (
          <ul className="border-line bg-surface divide-line mt-2 divide-y rounded-xl border">
            {insumos.map((i) => (
              <li
                key={i.insumoId}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-ink text-sm leading-5 font-semibold">
                    {i.nome}
                  </p>
                  <p className="text-ink-2 text-sm leading-5">
                    {descreverTolerancia(i.tolerancia, sigla(i.unidade))}
                    {i.categoria ? ` · ${i.categoria}` : ""}
                  </p>
                </div>
                <Link
                  href={`/estoque/insumos/${i.insumoId}#tolerancia`}
                  className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
                >
                  {podeEditar ? "Mudar" : "Ver"}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
