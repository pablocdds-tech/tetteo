import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { SugestaoDeCompras } from "@/modules/estoque/components/compras/sugestao-de-compras";
import {
  janelaValida,
  sugestoesDeCompra,
} from "@/modules/estoque/services/sugestao-de-compra";

import { criarCotacaoDaDespensa } from "../acoes-da-despensa";

/**
 * SUGESTÃO DE COMPRA — o que comprar, quanto, e a conta que explica.
 *
 * A janela de consumo mora no endereço (`?janela=14`): dá para mandar o link
 * e a outra pessoa vê a mesma conta. A rota junta Estoque e Compras — a ação
 * de levar a lista para a requisição vem de `acoes-da-despensa`, a mesma da
 * lista de compras de Insumos.
 */
export default async function PaginaDeCompras({
  searchParams,
}: {
  searchParams: Promise<{ janela?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Sugestão de compra" />
        <AvisoUnidade acao="Ver a sugestão de compra" />
      </div>
    );
  }

  const { janela } = await searchParams;
  const sugestoes = await sugestoesDeCompra(contexto, {
    janelaDias: janelaValida(janela),
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <Link
          href="/estoque"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para o Estoque
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Sugestão de compra"
            contexto={`${contexto.unidadeAtiva.nome} · consumo dos últimos ${sugestoes.janelaDias} dias · o sistema sugere, você decide — nada é enviado a fornecedor`}
          />
        </div>
      </div>

      <SugestaoDeCompras
        // A janela muda a conta inteira: a tela recomeça com as sugestões novas.
        key={sugestoes.janelaDias}
        sugestoes={sugestoes}
        unidade={contexto.unidadeAtiva.nome}
        podeEditarParametros={pode(contexto, "estoque.lancar")}
        podeCotar={pode(contexto, "compras.requisitar")}
        acaoDeCotar={criarCotacaoDaDespensa}
      />
    </div>
  );
}
