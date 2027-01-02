import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Indicador } from "@/design-system/indicador";
import { emReais } from "@/lib/exato";
import { formatarMoeda } from "@/lib/numero";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { PainelDeNiveis } from "@/modules/estoque/components/niveis/painel-de-niveis";
import { niveisDaLoja } from "@/modules/estoque/services/niveis";

/**
 * REPOSIÇÃO — o que está acabando, o que está sobrando e quanto custa.
 *
 * Parte do mínimo e do máximo cadastrados. A conta pelo CONSUMO (quanto
 * comprar, com prazo e cobertura) é da Sugestão de compra, e é para lá que o
 * botão leva: dois cálculos de quantidade na mesma tela seriam duas respostas
 * para a mesma pergunta.
 */
export default async function PaginaDeReposicao({
  searchParams,
}: {
  searchParams: Promise<{ nivel?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Reposição" />
        <AvisoUnidade acao="Ver a reposição" />
      </div>
    );
  }

  const [{ nivel }, niveis] = await Promise.all([
    searchParams,
    niveisDaLoja(contexto),
  ]);
  const { resumo, dinheiro } = niveis;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <Link
          href="/estoque/insumos"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          Voltar para Insumos
        </Link>
        <div className="mt-1">
          <CabecalhoDePagina
            titulo="Reposição"
            contexto={contexto.unidadeAtiva.nome}
            acao={
              <Link
                href="/estoque/compras"
                className={estiloDeBotao("primario", "medio")}
              >
                Sugestão de compra
              </Link>
            }
          />
        </div>
      </div>

      <div
        className={`grid min-w-0 grid-cols-2 gap-3 sm:gap-4 ${dinheiro ? "desk:grid-cols-4" : "sm:grid-cols-3"}`}
      >
        <Indicador
          rotulo="Críticos"
          valor={String(resumo.CRITICO)}
          tom={resumo.CRITICO > 0 ? "critico" : "normal"}
          apoio="zerados ou abaixo de ¼ do mínimo"
          comparacao=""
        />
        <Indicador
          rotulo="Baixos"
          valor={String(resumo.BAIXO)}
          tom={resumo.BAIXO > 0 ? "atencao" : "normal"}
          apoio="abaixo do mínimo"
          comparacao=""
        />
        <Indicador
          rotulo="Em excesso"
          valor={String(resumo.EXCESSO)}
          apoio={
            dinheiro && dinheiro.excessoCentavos > 0
              ? `${formatarMoeda(emReais(dinheiro.excessoCentavos))} parados`
              : "acima do máximo"
          }
          comparacao=""
        />
        {dinheiro && (
          <Indicador
            rotulo="Para repor"
            valor={
              dinheiro.reporCentavos === 0 && dinheiro.reporSemCusto > 0
                ? null
                : formatarMoeda(emReais(dinheiro.reporCentavos))
            }
            apoio={
              dinheiro.reporSemCusto > 0
                ? `até o mínimo; ${dinheiro.reporSemCusto} sem custo de fora`
                : "até o mínimo, pelo último preço"
            }
            comparacao=""
          />
        )}
      </div>

      <PainelDeNiveis
        niveis={niveis}
        filtroInicial={nivel === "excesso" ? "excesso" : "repor"}
      />
    </div>
  );
}
