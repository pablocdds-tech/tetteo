import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Tabela, type Coluna } from "@/design-system/tabela";
import { Vazio } from "@/design-system/vazio";
import { emReais, percentualDe, pontosPercentuais } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { EstornarProducao } from "@/modules/estoque/components/producao/estornar-producao";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";
import {
  listarProducoes,
  type ProducaoNaLista,
} from "@/modules/estoque/services/producao";

const qtd = (milesimos: number, rotulo: string) =>
  `${formatarQuantidade(milesimos / 1000)} ${sigla(rotulo)}`;

/**
 * PRODUÇÕES — o histórico do que mudou de forma.
 *
 * Cada linha responde, nesta ordem: quando, o que entrou, o que saiu, quanto
 * rendeu contra o esperado, e quanto o produto passou a custar. O estado vem
 * sempre em texto ("Registrada", "Estornada"), nunca só na cor.
 */
export default async function PaginaProducoes() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <CabecalhoDePagina titulo="Produções" />
        <AvisoUnidade acao="Registrar produção" />
      </div>
    );
  }

  const podeRegistrar = pode(contexto, "estoque.contar");
  const podeEstornar = pode(contexto, "estoque.conferir");
  const verCustos = pode(contexto, "estoque.custos");

  const [producoes, fuso] = await Promise.all([
    listarProducoes(contexto),
    fusoDaUnidade(contexto.unidadeAtiva.id),
  ]);

  const quando = new Intl.DateTimeFormat("pt-BR", {
    timeZone: fuso,
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  const colunas: Coluna<ProducaoNaLista>[] = [
    {
      chave: "quando",
      titulo: "Produção",
      principal: true,
      larguraMin: "11rem",
      celula: (p) => (
        <span className="block">
          <span className="block">
            {p.descricao ?? p.saidas.map((s) => s.nome).join(", ")}
          </span>
          <span className="text-ink-3 block text-xs leading-[18px] font-normal tabular-nums">
            {quando.format(p.ocorridaEm)} · {p.local}
            {p.registradaPor ? ` · ${p.registradaPor}` : ""}
          </span>
        </span>
      ),
    },
    {
      chave: "entrou",
      titulo: "Entrou",
      celula: (p) => (
        <ul className="flex flex-col gap-0.5">
          {p.entradas.map((e) => (
            <li key={e.insumoId}>
              <span className="tabular-nums">{qtd(e.milesimos, e.rotulo)}</span>{" "}
              de {e.nome}
              {e.perdaMilesimos > 0 && (
                <span className="text-warn block text-xs leading-[18px]">
                  {qtd(e.perdaMilesimos, e.rotulo)} perdido fora do normal
                </span>
              )}
            </li>
          ))}
        </ul>
      ),
    },
    {
      chave: "saiu",
      titulo: "Saiu",
      celula: (p) => (
        <ul className="flex flex-col gap-0.5">
          {p.saidas.map((s) => (
            <li key={s.insumoId}>
              <span className="tabular-nums">{qtd(s.milesimos, s.rotulo)}</span>{" "}
              de {s.nome}
            </li>
          ))}
        </ul>
      ),
    },
    {
      chave: "rendimento",
      titulo: "Rendimento",
      celula: (p) =>
        p.rendimentoBps === null ? (
          <span className="text-ink-3">Não se aplica</span>
        ) : (
          <span className="block">
            <span className="text-ink font-semibold tabular-nums">
              {percentualDe(p.rendimentoBps)}%
            </span>
            {p.rendimentoEsperadoBps !== null && p.desvioBps !== null && (
              <span
                className={`block text-xs leading-[18px] tabular-nums ${
                  p.desvioBps < 0 ? "text-warn" : "text-ink-3"
                }`}
              >
                esperado {percentualDe(p.rendimentoEsperadoBps)}% ·{" "}
                {p.desvioBps === 0
                  ? "no esperado"
                  : `${pontosPercentuais(p.desvioBps)} p.p.`}
              </span>
            )}
          </span>
        ),
    },
    ...(verCustos
      ? [
          {
            chave: "custo",
            titulo: "Custo",
            celula: (p: ProducaoNaLista) => (
              <ul className="flex flex-col gap-0.5">
                {p.saidas.map((s) => (
                  <li key={s.insumoId} className="tabular-nums">
                    {s.custoUnitarioExato === null
                      ? "—"
                      : `${formatarMoeda(s.custoUnitarioExato / 10_000)} por ${sigla(s.rotulo)}`}
                    {p.saidas.length > 1 && (
                      <span className="text-ink-3"> · {s.nome}</span>
                    )}
                  </li>
                ))}
                {p.custoTotalCentavos !== null && (
                  <li className="text-ink-3 text-xs leading-[18px] tabular-nums">
                    {formatarMoeda(emReais(p.custoTotalCentavos))} no total
                    {p.custoDaPerdaCentavos
                      ? ` · ${formatarMoeda(emReais(p.custoDaPerdaCentavos))} de perda`
                      : ""}
                  </li>
                )}
              </ul>
            ),
          } satisfies Coluna<ProducaoNaLista>,
        ]
      : []),
    {
      chave: "estado",
      titulo: "Estado",
      celula: (p) =>
        p.status === "ESTORNADA" ? (
          <span className="block">
            <Etiqueta tom="aviso">Estornada</Etiqueta>
            {p.motivoEstorno && (
              <span className="text-ink-3 mt-1 block text-xs leading-[18px]">
                {p.motivoEstorno}
              </span>
            )}
          </span>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <Etiqueta tom="ok">Registrada</Etiqueta>
            {podeEstornar && (
              <EstornarProducao
                producaoId={p.id}
                resumo={`${p.saidas
                  .map((s) => `${qtd(s.milesimos, s.rotulo)} de ${s.nome}`)
                  .join(", ")}, em ${quando.format(p.ocorridaEm)}`}
              />
            )}
          </span>
        ),
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <CabecalhoDePagina
        titulo="Produções"
        contexto={`O que mudou de forma na cozinha · ${contexto.unidadeAtiva.nome}`}
        acao={
          podeRegistrar ? (
            <Link
              href="/estoque/producao/nova"
              className={`${estiloDeBotao("primario")} max-md:h-11`}
            >
              Nova produção
            </Link>
          ) : undefined
        }
      />

      <Cartao>
        <Tabela
          legenda="Produções registradas, da mais recente para a mais antiga"
          colunas={colunas}
          linhas={producoes}
          chaveDaLinha={(p) => p.id}
          vazio={
            <Vazio
              icone="caixa-aberta"
              titulo="Nenhuma produção registrada"
              explicacao="Quando a cozinha transforma um insumo em outro — carne crua em carne preparada, coxão em bifes —, registre aqui. O estoque baixa de um lado, sobe do outro, e o custo acompanha."
              acao={
                podeRegistrar ? (
                  <Link
                    href="/estoque/producao/nova"
                    className={`${estiloDeBotao("primario")} max-md:h-11`}
                  >
                    Registrar a primeira
                  </Link>
                ) : undefined
              }
            />
          }
        />
      </Cartao>
    </div>
  );
}
