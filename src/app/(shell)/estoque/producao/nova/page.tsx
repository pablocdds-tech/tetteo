import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { FormularioDeProducao } from "@/modules/estoque/components/producao/formulario-producao";
import { listarInsumosParaEscolher } from "@/modules/estoque/services/insumos-do-estoque";
import { listarLocais } from "@/modules/estoque/services/rotinas";

/** A rota só delega: quem sabe o que é uma produção é o App de Estoque. */
export default async function PaginaNovaProducao() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.contar")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <CabecalhoDePagina titulo="Nova produção" />
        <AvisoUnidade acao="Registrar produção" />
      </div>
    );
  }

  const [insumos, locais] = await Promise.all([
    listarInsumosParaEscolher(contexto),
    listarLocais(contexto),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <CabecalhoDePagina
        titulo="Nova produção"
        contexto={`${contexto.unidadeAtiva.nome} · o cru baixa, o preparado sobe, e o custo passa de um para o outro`}
      />

      <FormularioDeProducao
        insumos={insumos}
        locais={locais}
        verCustos={pode(contexto, "estoque.custos")}
      />
    </div>
  );
}
