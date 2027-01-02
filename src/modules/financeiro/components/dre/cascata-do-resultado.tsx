import Link from "next/link";
import type { ReactNode } from "react";

import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { formatarMoeda } from "@/lib/numero";

import {
  mesDe,
  montarCascata,
  periodoAnterior,
  type CmvDaDre,
  type LinhaDaCascata,
} from "../../schemas/dre-cascata";
import type { DadosDaDre } from "../../services/dre";
import { comFiltros, formatarDia, plural } from "../formatos";

/**
 * O RESULTADO (DRE) — a cascata, por competência.
 *
 * Receita bruta − deduções = receita líquida − CMV = lucro bruto − despesas
 * (Pessoal, Ocupação, Operacional) = resultado operacional − financeiras =
 * resultado. Cada linha traz o valor, o % da receita, a comparação com o
 * período anterior e um link para os lançamentos que a formam.
 *
 * O CMV NÃO É CALCULADO AQUI. Ele chega pela prop `cmv` (do Estoque, fonte
 * única). Enquanto vier `null`, a linha diz que o CMV está indisponível e as
 * linhas abaixo dela mostram "—": um lucro sem o custo da mercadoria não é
 * lucro. `cmvDetalhe` é um espaço opcional, logo abaixo da cascata, para o
 * cartão do CMV.
 */
export function CascataDoResultado({
  dados,
  cmv,
  cmvDetalhe,
}: {
  dados: DadosDaDre;
  cmv: CmvDaDre;
  cmvDetalhe?: ReactNode;
}) {
  const linhas = montarCascata(dados.atual, dados.anterior, cmv);
  const { periodo, periodoAnterior: antes } = dados;
  const lista = (filtros: Record<string, string>) =>
    comFiltros("/financeiro/lancamentos", {
      baseData: "competencia",
      de: periodo.de,
      ate: periodo.ate,
      empresaId: dados.empresaId,
      ...filtros,
    });
  const mesCheio =
    mesDe(periodo.de).de === periodo.de &&
    mesDe(periodo.de).ate === periodo.ate;
  const navegar = (p: { de: string; ate: string }) =>
    comFiltros("/financeiro/dre", { ...p, empresaId: dados.empresaId });
  const proximo = mesDe(
    new Date(Date.parse(`${periodo.ate}T00:00:00Z`) + 86400000)
      .toISOString()
      .slice(0, 10),
  );
  const rotuloDoPeriodo = mesCheio
    ? new Intl.DateTimeFormat("pt-BR", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${periodo.de}T00:00:00Z`))
    : `${formatarDia(periodo.de, "ano")} a ${formatarDia(periodo.ate, "ano")}`;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Resultado (DRE)"
        contexto={`${dados.unidade} · ${rotuloDoPeriodo}`}
        acao={
          <Link
            href={comFiltros("/financeiro/canais", periodo)}
            className={`${estiloDeBotao("secundario")} max-md:h-11`}
          >
            Margem por canal
          </Link>
        }
      />

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {mesCheio && (
          <nav aria-label="Mês" className="flex items-center gap-2">
            <Link
              href={navegar(periodoAnterior(periodo.de, periodo.ate))}
              className={`${estiloDeBotao("secundario")} max-md:h-11`}
            >
              <Icone nome="seta-esquerda" tamanho={16} />
              Mês anterior
            </Link>
            <Link
              href={navegar(proximo)}
              className={`${estiloDeBotao("secundario")} max-md:h-11`}
            >
              Próximo mês
              <Icone nome="seta-direita" tamanho={16} />
            </Link>
          </nav>
        )}
        {/* GET: o período e a empresa vão para o endereço. */}
        <form
          method="get"
          action="/financeiro/dre"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Competência de
            <input
              type="date"
              name="de"
              required
              defaultValue={periodo.de}
              className={campo}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Até
            <input
              type="date"
              name="ate"
              required
              defaultValue={periodo.ate}
              className={campo}
            />
          </label>
          {dados.empresas.length > 0 && (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Empresa
              <select
                name="empresaId"
                defaultValue={dados.empresaId}
                className={campo}
              >
                <option value="">Consolidado</option>
                {dados.empresas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="submit"
            className={`${estiloDeBotao("secundario")} max-md:h-11`}
          >
            Aplicar
          </button>
        </form>
      </div>

      {dados.quantidade === 0 && (
        <p className="bg-surface-2 text-ink-2 rounded-md px-3 py-2 text-sm">
          Nenhum lançamento neste período.
          {dados.semCompetencia > 0 && (
            <>
              {" "}
              <Link
                className="text-accent font-semibold underline underline-offset-2"
                href="/financeiro/lancamentos?pendencia=sem-competencia"
              >
                {plural(
                  dados.semCompetencia,
                  "lançamento está",
                  "lançamentos estão",
                )}{" "}
                sem competência
              </Link>
              .
            </>
          )}
        </p>
      )}
      {dados.quantidade > 0 && dados.semCompetencia > 0 && (
        <p className="text-ink-3 text-sm">
          <Link
            className="text-accent font-semibold underline-offset-2 hover:underline"
            href="/financeiro/lancamentos?pendencia=sem-competencia"
          >
            {plural(
              dados.semCompetencia,
              "lançamento sem competência",
              "lançamentos sem competência",
            )}
          </Link>{" "}
          {dados.semCompetencia === 1 ? "fica" : "ficam"} de fora.
        </p>
      )}

      {dados.cartao.aIdentificar > 0 && (
        <p className="text-ink-3 text-sm">
          <Link
            className="text-accent font-semibold underline-offset-2 hover:underline"
            href="/financeiro/cartoes"
          >
            {plural(
              dados.cartao.aIdentificar,
              "compra no cartão a identificar",
              "compras no cartão a identificar",
            )}
          </Link>{" "}
          {dados.cartao.aIdentificar === 1 ? "fica" : "ficam"} de fora.
        </p>
      )}

      <Cartao como="section" className="min-w-0">
        <div
          aria-hidden
          className="text-ink-3 border-line hidden items-center gap-x-3 border-b px-4 py-2 text-xs font-semibold md:flex"
        >
          <div className={GRADE}>
            <span>Linha</span>
            <span className="text-right">Valor</span>
            <span className="text-right">% receita</span>
            <span className="text-right">
              {formatarDia(antes.de)} a {formatarDia(antes.ate)}
            </span>
          </div>
          <span className="w-8 flex-none" />
        </div>
        <ul className="divide-line divide-y">
          {linhas.map((l) => (
            <Linha
              key={l.chave}
              linha={l}
              cmv={cmv}
              href={
                l.grupoDre ? lista({ grupoDre: l.grupoDre, dre: "1" }) : null
              }
              hrefDaCategoria={(nome) =>
                dados.categorias[nome]
                  ? lista({ categoriaId: dados.categorias[nome], dre: "1" })
                  : null
              }
            />
          ))}
        </ul>
      </Cartao>

      {cmvDetalhe}

      <section aria-labelledby="dre-a-parte" className="flex flex-col gap-2">
        <h2 id="dre-a-parte" className="text-ink-2 text-sm font-semibold">
          Fora do resultado
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          <Parte
            rotulo="Compras de mercadoria"
            valor={dados.atual.comprasIgnoradas}
            anterior={dados.anterior.comprasIgnoradas}
            href={lista({ grupoDre: "MERCADORIA" })}
          />
          <Parte
            rotulo="Investimentos"
            valor={dados.atual.investimentos}
            anterior={dados.anterior.investimentos}
            href={lista({ grupoDre: "INVESTIMENTO", dre: "1" })}
          />
          <Parte
            rotulo="Sem classificação"
            valor={dados.atual.semClassificacao}
            anterior={dados.anterior.semClassificacao}
            href={lista({ pendencia: "sem-grupo-dre", dre: "1" })}
            atencao={dados.atual.semClassificacao !== 0}
          />
        </div>
      </section>

      {/* As regras do resultado ficam recolhidas, num lugar só. */}
      <details className="text-ink-3 text-xs leading-[18px]">
        <summary className="focus-visible:outline-accent flex min-h-11 w-fit cursor-pointer items-center font-semibold focus-visible:outline-2 md:min-h-8">
          Como foi calculado
        </summary>
        <p className="max-w-[72ch]">
          Por competência. O CMV vem do Estoque: compra de mercadoria e
          investimento não são custo do período.
          {dados.cartao.quantidade > 0 && (
            <>
              {" "}
              Inclui {formatarMoeda(dados.cartao.centavos / 100)} de{" "}
              {plural(
                dados.cartao.quantidade,
                "compra no cartão",
                "compras no cartão",
              )}
              , pela data da compra (
              <Link
                className="text-accent font-semibold underline underline-offset-2"
                href="/financeiro/cartoes"
              >
                Cartões
              </Link>
              ); o pagamento da fatura não entra de novo.
            </>
          )}
        </p>
      </details>
    </div>
  );
}

/** Rótulo | valor | % | período anterior — duas colunas no celular. */
const GRADE =
  "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 text-sm md:grid-cols-[minmax(0,1fr)_140px_72px_170px]";

const campo =
  "border-line-2 bg-surface text-ink focus-visible:outline-accent h-11 min-w-0 rounded-md border px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 md:h-10 md:text-sm";

const pct = (v: number | null) =>
  v === null
    ? "—"
    : `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** "+R$ 200,00 (+7,1%)" em relação ao período anterior, em texto. */
function variacao(atual: number | null, anterior: number | null) {
  if (atual === null || anterior === null) return null;
  const d = Math.round((atual - anterior) * 100) / 100;
  if (d === 0) return "igual";
  const sinal = d > 0 ? "+" : "−";
  const p =
    anterior !== 0
      ? ` (${sinal}${Math.abs((d / anterior) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)`
      : "";
  return `${sinal}${formatarMoeda(Math.abs(d))}${p}`;
}

function Linha({
  linha: l,
  cmv,
  href,
  hrefDaCategoria,
}: {
  linha: LinhaDaCascata;
  cmv: CmvDaDre;
  href: string | null;
  hrefDaCategoria: (nome: string) => string | null;
}) {
  const total = l.tipo === "soma";
  const ehCmv = l.tipo === "cmv";
  const negativo = total && l.valor !== null && l.valor < 0;
  const prefixo =
    l.tipo === "soma" ? (l.chave === "receita" ? "" : "= ") : "− ";
  // O selo ao lado já diz se o CMV é real, estimado ou indisponível.
  const rotulo = ehCmv ? "CMV" : l.rotulo;
  const colunas = (
    valor: number | null,
    percentual: number | null,
    anterior: number | null,
    forte: boolean,
  ) => (
    <>
      <span
        className={`text-right tabular-nums ${forte ? "font-semibold" : ""} ${valor === null ? "text-ink-3" : negativo && forte ? "text-bad" : ""}`}
      >
        {valor === null ? "—" : formatarMoeda(valor)}
      </span>
      <span className="text-ink-2 text-right tabular-nums max-md:hidden">
        {pct(percentual)}
      </span>
      <span className="text-ink-3 text-right text-xs tabular-nums max-md:col-span-2 max-md:text-left">
        <span className="md:hidden">{pct(percentual)} da receita · antes </span>
        {anterior === null ? "—" : formatarMoeda(anterior)}
        {variacao(valor, anterior) && (
          <span className="block max-md:inline">
            <span className="md:hidden"> · </span>
            {variacao(valor, anterior)}
          </span>
        )}
      </span>
    </>
  );
  const ir = (destino: string | null, nome: string) => (
    <span className="w-11 flex-none md:w-8">
      {destino && (
        <Link
          href={destino}
          aria-label={`Ver os lançamentos de ${nome}`}
          className="text-accent hover:bg-surface-2 focus-visible:outline-accent grid size-11 place-items-center rounded-md focus-visible:outline-2 md:size-8"
        >
          <Icone nome="seta-direita" tamanho={16} />
        </Link>
      )}
    </span>
  );

  return (
    <li className={total ? "bg-surface-2/60" : ""}>
      <div className="flex items-center gap-x-3 px-4 py-2.5">
        <div className={GRADE}>
          <span className={`min-w-0 ${total ? "font-semibold" : ""}`}>
            <span className="text-ink-3" aria-hidden>
              {prefixo}
            </span>
            {rotulo}
            {ehCmv && cmv && l.valor !== null && (
              <>
                {" "}
                <Etiqueta tom={cmv.tipo === "REAL" ? "ok" : "aviso"}>
                  {cmv.tipo === "REAL" ? "Real" : "Estimado"}
                </Etiqueta>
              </>
            )}
            {ehCmv && l.valor === null && (
              <>
                {" "}
                <Etiqueta tom="neutro">Indisponível</Etiqueta>
              </>
            )}
          </span>
          {colunas(l.valor, l.percentual, l.anterior, total)}
        </div>
        {ir(href, l.rotulo)}
      </div>
      {l.filhos && l.filhos.length > 0 && (
        <details className="group border-line border-t border-dashed">
          <summary className="text-accent focus-visible:outline-accent flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-4 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 md:min-h-8 [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open:rotate-180">
              <Icone nome="seta-baixo" tamanho={14} />
            </span>
            {plural(l.filhos.length, "categoria", "categorias")}
          </summary>
          <ul className="divide-line border-line divide-y border-t">
            {l.filhos.map((f) => (
              <li
                key={f.categoria}
                className="flex items-center gap-x-3 py-1.5 pr-4 pl-8"
              >
                <div className={GRADE}>
                  <span className="text-ink-2 min-w-0 break-words">
                    {f.categoria}
                  </span>
                  {colunas(f.valor, f.percentual, f.anterior, false)}
                </div>
                {ir(hrefDaCategoria(f.categoria), f.categoria)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Parte({
  rotulo,
  valor,
  anterior,
  href,
  atencao = false,
}: {
  rotulo: string;
  valor: number;
  anterior: number;
  href: string;
  atencao?: boolean;
}) {
  return (
    <Link
      href={href}
      className="bg-surface border-line hover:bg-surface-2 focus-visible:outline-accent flex flex-col gap-0.5 rounded-lg border px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-3"
    >
      <h3 className="text-ink-2 text-sm font-semibold">{rotulo}</h3>
      <p
        className={`text-[20px] leading-7 font-semibold tabular-nums ${atencao ? "text-warn" : ""}`}
      >
        {formatarMoeda(valor)}
      </p>
      <p className="text-ink-3 text-xs leading-[18px]">
        {atencao ? "Falta classificar · " : ""}
        antes {formatarMoeda(anterior)}
      </p>
    </Link>
  );
}
