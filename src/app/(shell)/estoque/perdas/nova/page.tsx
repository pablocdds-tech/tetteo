import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { RegistroRapidoDePerda } from "@/modules/estoque/components/perdas/registro-rapido";
import { listarInsumosParaEscolher } from "@/modules/estoque/services/insumos-do-estoque";
import { listarLocais } from "@/modules/estoque/services/rotinas";

/** Registrar uma perda: coluna única, feita para o celular na cozinha. */
export default async function PaginaNovaPerda() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.contar")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <CabecalhoDePagina titulo="Registrar perda" />
        <AvisoUnidade acao="Registrar perda" />
      </div>
    );
  }

  const [insumos, locais] = await Promise.all([
    listarInsumosParaEscolher(contexto),
    listarLocais(contexto),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <CabecalhoDePagina
        titulo="Registrar perda"
        contexto={`${contexto.unidadeAtiva.nome} · o estoque baixa na hora`}
      />
      <RegistroRapidoDePerda
        insumos={insumos.map((i) => ({
          id: i.id,
          nome: i.nome,
          categoria: i.categoria,
          rotulo: i.rotulo,
          custoExato: i.custoExato,
          saldos: i.saldos,
        }))}
        locais={locais}
      />
    </div>
  );
}
