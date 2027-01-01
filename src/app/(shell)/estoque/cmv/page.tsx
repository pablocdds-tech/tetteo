import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { percentualDe } from "@/lib/exato";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import {
  CartaoDoCmv,
  DiagnosticoDoCmv,
  HistoricoDoCmv,
  MemoriaDeCalculo,
  OndeOCustoEsta,
  RealContraTeorico,
} from "@/modules/estoque/components/cmv/quadros";
import {
  cmvDeUmPeriodo,
  painelDeCmvDoEstoque,
} from "@/modules/estoque/services/fechamento-cmv";

/**
 * O CMV.
 *
 * A tela responde, de cima para baixo, na ordem em que o dono pergunta:
 * quanto está, se está na meta, quanto isso vale em dinheiro, se dá para
 * confiar, o que mudou e por quê — e, para quem quer conferir, a conta
 * inteira com a origem de cada número.
 *
 * O recorte vai na URL (`?ver=mes`, `?semana=2027-01-04`, `?de=…&ate=…`):
 * endereço que alguém mandou no WhatsApp abre no mesmo número.
 */

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export default async function PaginaCmv({
  searchParams,
}: {
  searchParams: Promise<{
    ver?: string;
    semana?: string;
    de?: string;
    ate?: string;
  }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.custos")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="CMV" />
        <AvisoUnidade acao="Ver o CMV" />
      </div>
    );
  }

  const { ver, semana, de, ate } = await searchParams;
  const painel = await painelDeCmvDoEstoque(contexto);
  const fuso = painel.configuracao.calendario.fuso;
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: fuso,
  });

  // ---- Qual período está aberto em detalhe ----
  let detalhe = painel.semanaAnterior;
  let diagnostico = painel.diagnosticoDaSemana;
  let tituloDoDetalhe = "Semana anterior";
  let recorte = "semana-anterior";
  let erro: string | null = null;

  try {
    if (semana && DIA.test(semana)) {
      const r = await cmvDeUmPeriodo(contexto, { tipo: "SEMANA", dia: semana });
      detalhe = r.atual;
      diagnostico = r.diagnostico;
      tituloDoDetalhe = `Semana de ${r.atual.periodo.rotulo}`;
      recorte = "semana";
    } else if (de && ate && DIA.test(de) && DIA.test(ate)) {
      const r = await cmvDeUmPeriodo(contexto, {
        tipo: "PERSONALIZADO",
        de,
        ate,
      });
      detalhe = r.atual;
      diagnostico = r.diagnostico;
      tituloDoDetalhe = `Período de ${r.atual.periodo.rotulo}`;
      recorte = "periodo";
    } else if (ver === "mes") {
      detalhe = painel.mesAtual;
      diagnostico = painel.diagnosticoDoMes;
      tituloDoDetalhe = "Mês atual";
      recorte = "mes";
    } else if (ver === "mes-anterior") {
      detalhe = painel.mesAnterior;
      tituloDoDetalhe = "Mês anterior";
      recorte = "mes-anterior";
    } else if (ver === "semana-atual") {
      detalhe = painel.semanaAtual;
      tituloDoDetalhe = "Semana atual";
      recorte = "semana-atual";
    } else if (ver === "ano") {
      detalhe = painel.ano;
      tituloDoDetalhe = "Acumulado do ano";
      recorte = "ano";
    }
  } catch (e) {
    erro =
      e instanceof Error ? e.message : "Não foi possível apurar esse período.";
  }

  const c12 = painel.consolidado12Semanas;
  const podeFechar = pode(contexto, "estoque.conferir");
  const semanaDoFechamento = painel.semanaAnterior.periodo.primeiroDia;

  const RECORTES = [
    ["semana-atual", "Semana atual", "/estoque/cmv?ver=semana-atual"],
    ["semana-anterior", "Semana anterior", "/estoque/cmv"],
    ["mes", "Mês atual", "/estoque/cmv?ver=mes"],
    ["mes-anterior", "Mês anterior", "/estoque/cmv?ver=mes-anterior"],
    ["ano", "Ano", "/estoque/cmv?ver=ano"],
  ] as const;

  return (
    <div className="mx-auto flex w-full max-w-[var(--width-data)] flex-col gap-4">
      <CabecalhoDePagina
        titulo="CMV"
        contexto={`Custo da mercadoria vendida · ${contexto.unidadeAtiva.nome} · meta de ${percentualDe(painel.configuracao.regras.metaBps)}%${painel.configuracao.ehPadrao ? " (padrão — ainda não configurada)" : ""}`}
        controles={
          <Link
            href="/estoque/cmv/configuracao"
            className={`${estiloDeBotao("fantasma", "medio")} h-11`}
          >
            Configurar
          </Link>
        }
        acao={
          podeFechar ? (
            <Link
              href={`/estoque/cmv/fechamento?semana=${semanaDoFechamento}`}
              className={`${estiloDeBotao("primario", "medio")} h-11`}
            >
              Fechar a semana
            </Link>
          ) : undefined
        }
      />

      {/* ---- Em dez segundos: mês, semana e o que está em andamento ---- */}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
        <CartaoDoCmv
          titulo="CMV do mês"
          periodo={painel.mesAtual}
          href="/estoque/cmv?ver=mes#conta"
          destaque
        />
        <CartaoDoCmv
          titulo="CMV da semana anterior"
          periodo={painel.semanaAnterior}
          href="/estoque/cmv#conta"
          destaque
        />
        <CartaoDoCmv
          titulo="Semana atual"
          periodo={painel.semanaAtual}
          href="/estoque/cmv?ver=semana-atual#conta"
        />
      </div>

      {c12.percentualBps !== null && (
        <p className="border-line-2 bg-surface-2 text-ink-2 rounded-lg border border-dashed px-4 py-3 text-sm leading-5">
          Nas últimas semanas completas, somando valor a valor: CMV de{" "}
          <strong className="text-ink font-semibold tabular-nums">
            {percentualDe(c12.percentualBps)}%
          </strong>
          . É a divisão dos totais — não a média dos percentuais de cada semana.
        </p>
      )}

      <div className="desk:grid-cols-[3fr_2fr] grid min-w-0 grid-cols-1 items-start gap-4">
        <HistoricoDoCmv
          pontos={painel.historico}
          metaBps={painel.configuracao.regras.metaBps}
        />
        <RealContraTeorico periodo={detalhe} />
      </div>

      {/* ---- O período em detalhe ---- */}
      <nav
        aria-label="Período em detalhe"
        className="mt-2 flex flex-wrap gap-2"
      >
        {RECORTES.map(([valor, rotulo, href]) => (
          <Link
            key={valor}
            href={`${href}#conta`}
            aria-current={recorte === valor ? "page" : undefined}
            className={`inline-flex h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors duration-150 ${
              recorte === valor
                ? "border-accent bg-accent-sub text-accent"
                : "border-line-2 bg-surface text-ink-2"
            }`}
          >
            {rotulo}
          </Link>
        ))}
      </nav>

      <form
        action="/estoque/cmv"
        className="flex flex-wrap items-end gap-3"
        aria-label="Período personalizado"
      >
        <label className="text-ink-2 flex flex-col gap-1 text-sm leading-5">
          De
          <input
            type="date"
            name="de"
            defaultValue={de ?? ""}
            required
            className="border-line-2 bg-surface text-ink h-11 rounded-md border px-3 text-base"
          />
        </label>
        <label className="text-ink-2 flex flex-col gap-1 text-sm leading-5">
          Até
          <input
            type="date"
            name="ate"
            defaultValue={ate ?? ""}
            required
            className="border-line-2 bg-surface text-ink h-11 rounded-md border px-3 text-base"
          />
        </label>
        <button
          type="submit"
          className={`${estiloDeBotao("secundario", "medio")} h-11`}
        >
          Ver período
        </button>
      </form>

      {erro && (
        <p
          role="alert"
          className="bg-bad-sub text-bad rounded-md px-3 py-2 text-sm leading-5"
        >
          {erro}
        </p>
      )}

      <h2
        id="conta"
        className="text-ink scroll-mt-20 text-[20px] leading-7 font-semibold tracking-tight"
      >
        {tituloDoDetalhe}
        <span className="text-ink-3 ml-2 text-sm leading-5 font-normal">
          {detalhe.periodo.rotulo}
        </span>
      </h2>

      {detalhe.apuracao.faltas.length > 0 &&
        detalhe.apuracao.tipo !== "INDISPONIVEL" && (
          <section className="border-warn/30 bg-warn-sub rounded-xl border p-4">
            <h3 className="text-warn text-sm leading-5 font-semibold">
              O que falta para este número ser melhor
            </h3>
            <ul className="mt-2 flex flex-col gap-2">
              {detalhe.apuracao.faltas.map((f) => (
                <li key={f.codigo} className="text-ink text-sm leading-5">
                  {f.texto}{" "}
                  <Link
                    href={f.acao.rota}
                    className="text-accent font-semibold underline underline-offset-2"
                  >
                    {f.acao.rotulo}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

      <div className="desk:grid-cols-2 grid min-w-0 grid-cols-1 items-start gap-4">
        <div className="flex min-w-0 flex-col gap-4">
          {detalhe.apuracao.tipo === "INDISPONIVEL" ? (
            <CartaoDoCmv titulo={tituloDoDetalhe} periodo={detalhe} />
          ) : (
            <MemoriaDeCalculo periodo={detalhe} dataHora={dataHora} />
          )}
          <DiagnosticoDoCmv
            diagnostico={diagnostico}
            titulo="O que mudou, e o que os dados sustentam"
          />
        </div>
        <OndeOCustoEsta periodo={detalhe} />
      </div>

      <p className="text-ink-3 text-sm leading-5">
        Precisa comparar duas contagens específicas, de um lugar só?{" "}
        <Link
          href="/estoque/cmv/comparar"
          className="text-accent font-semibold underline underline-offset-2"
        >
          Comparar duas contagens
        </Link>
        .
        {painel.saiposAte &&
          ` Vendas da Saipos sincronizadas até ${dataHora.format(new Date(painel.saiposAte))}.`}
      </p>
    </div>
  );
}
