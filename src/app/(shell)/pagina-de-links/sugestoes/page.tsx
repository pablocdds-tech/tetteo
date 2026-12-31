import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Vazio } from "@/design-system/vazio";
import { ArquivarSugestao } from "@/modules/links/components/painel/arquivar-sugestao";
import { quando } from "@/modules/links/components/painel/quando";
import { listarSugestoes } from "@/modules/links/services/sugestoes";

export default async function Sugestoes({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para ver as sugestões dela.
      </p>
    );
  const arquivadas = (await searchParams).ver === "arquivadas";
  const sugestoes = await listarSugestoes(ctx, arquivadas);
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Sugestões"
        contexto="O que os clientes escreveram na página de links."
        controles={
          <Link
            href={
              arquivadas
                ? "/pagina-de-links/sugestoes"
                : "/pagina-de-links/sugestoes?ver=arquivadas"
            }
            className="text-accent text-sm font-semibold"
          >
            {arquivadas ? "Ver as novas" : "Ver as arquivadas"}
          </Link>
        }
      />
      <Cartao>
        {sugestoes.length === 0 ? (
          <Vazio
            titulo={
              arquivadas
                ? "Nenhuma sugestão arquivada"
                : "Nenhuma sugestão nova"
            }
            explicacao="Quando um cliente escrever pela página, aparece aqui."
          />
        ) : (
          <ul className="divide-line divide-y">
            {sugestoes.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {s.nome}{" "}
                    <span className="text-ink-3 font-normal">
                      {quando(s.criadoEm)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm break-words whitespace-pre-line">
                    {s.texto}
                  </p>
                </div>
                {pode(ctx, "links.editar") && (
                  <ArquivarSugestao id={s.id} arquivada={arquivadas} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
