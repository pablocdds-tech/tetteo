import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { RegistroRapidoDePerda } from "@/modules/estoque/components/perdas/registro-rapido";
import { listarInsumosParaEscolher } from "@/modules/estoque/services/insumos-do-estoque";
import { motivosParaRegistrar } from "@/modules/estoque/services/motivos-de-perda";
import { listarLocais } from "@/modules/estoque/services/rotinas";

/** Registrar uma perda: coluna única, feita para o celular na cozinha. */
export default async function PaginaNovaPerda({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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

  const [insumos, locais, motivos, parametros] = await Promise.all([
    listarInsumosParaEscolher(contexto),
    listarLocais(contexto),
    motivosParaRegistrar(contexto),
    searchParams,
  ]);

  // O atalho de Validades ("registrar perda deste lote") chega pelo endereço.
  // São só sugestões de preenchimento: o componente confere cada uma contra
  // as listas desta loja, e o servidor confere tudo de novo ao registrar.
  const texto = (chave: string) => {
    const valor = parametros[chave];
    return typeof valor === "string" && valor.length <= 160 ? valor : undefined;
  };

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
        motivos={motivos}
        podeCadastrarMotivos={pode(contexto, "estoque.conferir")}
        inicial={{
          insumoId: texto("insumo"),
          localId: texto("local"),
          quantidade: texto("quantidade"),
          motivo: texto("motivo"),
          observacao: texto("observacao"),
        }}
      />
    </div>
  );
}
