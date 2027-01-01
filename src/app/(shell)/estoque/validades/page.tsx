import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { PainelDeValidades } from "@/modules/estoque/components/validade/painel-de-validades";
import { diaPorExtenso } from "@/modules/estoque/schemas/validade";
import { listarInsumosParaEscolher } from "@/modules/estoque/services/insumos-do-estoque";
import { listarLocais } from "@/modules/estoque/services/rotinas";
import { listarValidades } from "@/modules/estoque/services/validades";

/** VALIDADES — os lotes com data: vencidos, vencendo em 7 dias, depois. */
export default async function PaginaDeValidades() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <CabecalhoDePagina titulo="Validades" />
        <AvisoUnidade acao="Ver as validades" />
      </div>
    );
  }

  const podeRegistrar =
    pode(contexto, "estoque.contar") || pode(contexto, "estoque.lancar");

  const [validades, insumos, locais] = await Promise.all([
    listarValidades(contexto),
    podeRegistrar ? listarInsumosParaEscolher(contexto) : Promise.resolve([]),
    listarLocais(contexto),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div>
        <Link
          href="/estoque"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para o Estoque
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Validades"
            contexto={`${contexto.unidadeAtiva.nome} · hoje é ${diaPorExtenso(validades.hoje)}`}
          />
        </div>
      </div>

      <PainelDeValidades
        validades={validades}
        // Só o que a busca precisa: nome, categoria e unidade. O custo dos
        // insumos não vai para esta tela.
        insumos={insumos.map((i) => ({
          id: i.id,
          nome: i.nome,
          categoria: i.categoria,
          rotulo: i.rotulo,
        }))}
        locais={locais}
        podeRegistrar={podeRegistrar}
        podeRegistrarPerda={pode(contexto, "estoque.contar")}
      />
    </div>
  );
}
