import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto } from "@/core/sessao/contexto";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Indicador } from "@/design-system/indicador";
import { Tabela, type Coluna } from "@/design-system/tabela";
import { Vazio } from "@/design-system/vazio";
import { emReais } from "@/lib/exato";
import { formatarMoeda } from "@/lib/numero";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { VariacaoDePreco } from "@/modules/estoque/components/precos/variacao";
import { formatadorDaLoja } from "@/modules/estoque/schemas/datas";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";
import {
  podeVerPrecos,
  variacoesDePreco,
  type LinhaDePreco,
} from "@/modules/estoque/services/precos";

/**
 * PREÇOS DE COMPRA — o que mudou desde a compra anterior.
 *
 * O período mora no endereço (`?dias=60`): o link mandado para o sócio abre a
 * mesma lista.
 */

const PERIODOS = [30, 60, 90] as const;

export default async function PaginaDePrecos({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!podeVerPrecos(contexto)) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Preços de compra" />
        <AvisoUnidade acao="Ver os preços de compra" />
      </div>
    );
  }

  const pedido = Number((await searchParams).dias);
  const dias = PERIODOS.find((p) => p === pedido) ?? 30;
  const [precos, fuso] = await Promise.all([
    variacoesDePreco(contexto, { dias }),
    fusoDaUnidade(contexto.unidadeAtiva.id),
  ]);
  const datas = formatadorDaLoja(fuso);
  const subiram = precos.linhas.filter((l) => l.bps > 0).length;
  const cairam = precos.linhas.filter((l) => l.bps < 0).length;
  const comparados = precos.linhas.length;

  const preco = (custoExato: number, unidade: string) => (
    <>
      {formatarMoeda(custoExato / 10_000)}
      <span className="text-ink-3">/{unidade}</span>
    </>
  );

  const colunas: Coluna<LinhaDePreco>[] = [
    {
      chave: "insumo",
      titulo: "Insumo",
      principal: true,
      larguraMin: "11rem",
      celula: (l) => (
        <Link
          href={`/estoque/insumos/${l.insumoId}`}
          className="hover:text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-0"
        >
          {l.nome}
        </Link>
      ),
    },
    {
      chave: "anterior",
      titulo: "Antes",
      numerica: true,
      celula: (l) => (
        <>
          {preco(l.anterior.custoExato, l.unidade)}
          <span className="text-ink-3 block text-xs leading-[18px]">
            {datas.dia(l.anterior.recebidaEm)}
          </span>
        </>
      ),
    },
    {
      chave: "ultima",
      titulo: "Última compra",
      numerica: true,
      celula: (l) => (
        <>
          <span className="text-ink">
            {preco(l.ultima.custoExato, l.unidade)}
          </span>
          <span className="text-ink-3 block text-xs leading-[18px]">
            {datas.dia(l.ultima.recebidaEm)}
          </span>
        </>
      ),
    },
    {
      chave: "variacao",
      titulo: "Variação",
      numerica: true,
      celula: (l) => <VariacaoDePreco bps={l.bps} />,
    },
    {
      chave: "impacto",
      titulo: "Nesta compra",
      numerica: true,
      celula: (l) =>
        l.impactoCentavos === 0 ? (
          <span className="text-ink-3">—</span>
        ) : (
          `${formatarMoeda(emReais(Math.abs(l.impactoCentavos)))} ${l.impactoCentavos > 0 ? "a mais" : "a menos"}`
        ),
    },
    {
      chave: "fornecedor",
      titulo: "Fornecedor",
      celula: (l) =>
        l.ultima.fornecedor === l.anterior.fornecedor ? (
          l.ultima.fornecedor
        ) : (
          <>
            {l.ultima.fornecedor}
            <span className="text-ink-3 block text-xs leading-[18px]">
              antes: {l.anterior.fornecedor}
            </span>
          </>
        ),
    },
  ];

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
            titulo="Preços de compra"
            contexto={contexto.unidadeAtiva.nome}
            controles={
              <nav
                aria-label="Período das compras"
                className="bg-surface-2 border-line inline-flex rounded-md border p-0.5"
              >
                {PERIODOS.map((p) => (
                  <Link
                    key={p}
                    href={`/estoque/insumos/precos?dias=${p}`}
                    aria-current={p === dias ? "page" : undefined}
                    className={`focus-visible:outline-accent inline-flex h-10 items-center rounded-sm px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 md:h-8 ${
                      p === dias
                        ? "bg-surface text-ink"
                        : "text-ink-2 hover:text-ink"
                    }`}
                  >
                    {p} dias
                  </Link>
                ))}
              </nav>
            }
          />
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>*:last-child]:col-span-2">
        <Indicador
          rotulo="Subiram"
          valor={comparados > 0 ? String(subiram) : null}
          tom={subiram > 0 ? "atencao" : "normal"}
          apoio={`de ${comparados} ${comparados === 1 ? "comparado" : "comparados"}`}
          comparacao=""
        />
        <Indicador
          rotulo="Caíram"
          valor={comparados > 0 ? String(cairam) : null}
          apoio={`de ${comparados} ${comparados === 1 ? "comparado" : "comparados"}`}
          comparacao=""
        />
        <Indicador
          rotulo="Pago a mais"
          valor={
            comparados > 0 ? formatarMoeda(emReais(precos.aMaisCentavos)) : null
          }
          apoio="nas últimas compras do que subiu"
          comparacao=""
        />
      </div>

      <Cartao como="section" className="min-w-0 overflow-hidden">
        <TituloDeSecao
          apoio={
            precos.semComparacao > 0
              ? `${precos.semComparacao} sem compra anterior para comparar`
              : undefined
          }
        >
          Última compra × a anterior
        </TituloDeSecao>
        <Tabela
          legenda="Preço da última compra de cada insumo comparado com o da compra anterior"
          colunas={colunas}
          linhas={precos.linhas}
          chaveDaLinha={(l) => l.insumoId}
          vazio={
            <Vazio
              icone="moeda"
              titulo={`Nada para comparar em ${dias} dias`}
              explicacao="A comparação aparece na segunda nota lançada de um insumo."
            />
          }
        />
      </Cartao>
    </div>
  );
}
