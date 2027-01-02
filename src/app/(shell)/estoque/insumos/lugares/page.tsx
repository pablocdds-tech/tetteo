import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Vazio } from "@/design-system/vazio";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { CadastroDeLugares } from "@/modules/estoque/components/lugares/cadastro-de-lugares";
import { listarLugares } from "@/modules/estoque/services/lugares";

/** Os lugares do estoque desta loja, na ordem em que a contagem os percorre. */
export default async function PaginaDeLugares() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  const podeEditar = pode(contexto, "estoque.lancar");
  const lugares = contexto.unidadeAtiva ? await listarLugares(contexto) : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div>
        <Link
          href="/estoque/insumos"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para Insumos
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Lugares"
            contexto={
              contexto.unidadeAtiva
                ? `${contexto.unidadeAtiva.nome} · na ordem da contagem`
                : undefined
            }
          />
        </div>
      </div>

      {lugares === null ? (
        <AvisoUnidade acao="Ver os lugares do estoque" />
      ) : (
        <>
          {lugares.length === 0 && (
            <Cartao>
              <Vazio
                icone="caixa"
                titulo="Nenhum lugar nesta loja"
                explicacao={
                  podeEditar
                    ? "Crie o primeiro: câmara fria, estoque seco, balcão."
                    : "Quem lança notas pode criar o primeiro."
                }
              />
            </Cartao>
          )}
          <CadastroDeLugares lugares={lugares} podeEditar={podeEditar} />
        </>
      )}
    </div>
  );
}
