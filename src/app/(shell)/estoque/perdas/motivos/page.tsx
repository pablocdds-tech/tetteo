import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { CadastroDeMotivos } from "@/modules/estoque/components/perdas/cadastro-de-motivos";
import { listarMotivos } from "@/modules/estoque/services/motivos-de-perda";

/** Os motivos de perda da organização: os botões da perda rápida. */
export default async function PaginaDeMotivos() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  const { motivos, personalizado } = await listarMotivos(contexto);
  const podeEditar = pode(contexto, "estoque.conferir");

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <div>
        <Link
          href="/estoque/perdas"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para Perdas
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Motivos de perda"
            contexto={
              podeEditar
                ? "Os botões que aparecem ao registrar uma perda. Vale para toda a organização."
                : "Os botões que aparecem ao registrar uma perda. Mudar exige a permissão de conferir contagens."
            }
          />
        </div>
      </div>
      <CadastroDeMotivos
        motivos={motivos}
        personalizado={personalizado}
        podeEditar={podeEditar}
      />
    </div>
  );
}
