import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { percentualDe } from "@/lib/exato";
import { formatarMoeda } from "@/lib/numero";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { FecharSemana } from "@/modules/estoque/components/cmv/fechar-semana";
import {
  primeiraFrase,
  ROTULO_DO_TIPO,
} from "@/modules/estoque/components/cmv/quadros";
import {
  fechamentoDaSemana,
  type SituacaoDaSemana,
} from "@/modules/estoque/services/fechamento-cmv";
import { fusoDaUnidade } from "@/modules/estoque/services/fuso";
import { somarDias } from "@/server/cmv";

/**
 * O FECHAMENTO DA SEMANA.
 *
 * Uma lista de conferência, de cima para baixo, na ordem em que as coisas
 * precisam estar certas: vendas, compras, notas, produção, perdas, contagens,
 * custos — e só então o número. Cada linha diz em que pé está e leva até onde
 * se resolve. Passo em ordem mostra só o resumo; o texto inteiro aparece
 * quando há algo a olhar.
 */

const SITUACAO: Record<
  SituacaoDaSemana,
  { texto: string; tom: "ok" | "aviso" | "info" | "neutro" }
> = {
  EM_ANDAMENTO: { texto: "Semana em andamento", tom: "info" },
  AGUARDANDO_CONFERENCIA: { texto: "Aguardando conferência", tom: "aviso" },
  DADOS_INCOMPLETOS: { texto: "Dados incompletos", tom: "aviso" },
  PRONTA: { texto: "Pronta para fechamento", tom: "ok" },
  FECHADA: { texto: "Fechada", tom: "ok" },
  REABERTA: { texto: "Reaberta", tom: "aviso" },
};

const moeda = (centavos: number) => formatarMoeda(centavos / 100);

export default async function PaginaFechamento({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.custos")) notFound();
  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <CabecalhoDePagina titulo="Fechamento da semana" />
        <AvisoUnidade acao="Fechar a semana" />
      </div>
    );
  }

  const { semana } = await searchParams;
  const fuso = await fusoDaUnidade(contexto.unidadeAtiva.id);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(
    new Date(),
  );
  const dia =
    semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : somarDias(hoje, -7);

  const f = await fechamentoDaSemana(contexto, dia);
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: fuso,
  });
  const a = f.apuracao.apuracao;
  const i = f.apuracao.indicador;
  const travado = f.passos.some((p) => p.situacao === "PENDENTE");
  const podeFechar = pode(contexto, "estoque.conferir");
  const situacao = SITUACAO[f.situacao];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Fechamento da semana"
        contexto={`${f.periodo.rotulo} · ${contexto.unidadeAtiva.nome}`}
        controles={
          <>
            <Link
              href={`/estoque/cmv/fechamento?semana=${somarDias(f.periodo.primeiroDia, -7)}`}
              className={`${estiloDeBotao("secundario", "medio")} h-11`}
            >
              Semana anterior
            </Link>
            <Link
              href={`/estoque/cmv/fechamento?semana=${somarDias(f.periodo.primeiroDia, 7)}`}
              className={`${estiloDeBotao("secundario", "medio")} h-11`}
            >
              Semana seguinte
            </Link>
          </>
        }
      />

      <section className="border-line bg-surface rounded-xl border p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Etiqueta tom={situacao.tom}>{situacao.texto}</Etiqueta>
          <Etiqueta
            tom={
              a.tipo === "REAL"
                ? "ok"
                : a.tipo === "ESTIMADO"
                  ? "aviso"
                  : "neutro"
            }
          >
            CMV {ROTULO_DO_TIPO[a.tipo].toLowerCase()}
          </Etiqueta>
        </div>
        <p className="text-ink mt-3 text-[28px] leading-[34px] font-semibold tracking-tight tabular-nums">
          {a.tipo === "INDISPONIVEL"
            ? "—"
            : i.percentualBps === null
              ? `${moeda(a.cmv ?? 0)} · sem percentual`
              : `${percentualDe(i.percentualBps)}%`}
        </p>
        {a.cmv !== null && (
          <p className="text-ink-2 text-sm leading-5 tabular-nums">
            {moeda(a.cmv)}
            {f.apuracao.receita.centavos !== null &&
              ` ÷ ${moeda(f.apuracao.receita.centavos)}`}
            {" · "}meta {percentualDe(i.metaBps)}%
          </p>
        )}
        <Link
          href={`/estoque/cmv?semana=${f.periodo.primeiroDia}#conta`}
          className="text-accent mt-2 inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
        >
          Ver a conta
        </Link>
      </section>

      <ol className="border-line bg-surface divide-line divide-y rounded-xl border">
        {f.passos.map((p, n) => (
          <li key={p.chave} className="flex items-start gap-3 p-4">
            <span
              className={`mt-0.5 flex-none ${
                p.situacao === "OK"
                  ? "text-ok"
                  : p.situacao === "ATENCAO"
                    ? "text-warn"
                    : "text-bad"
              }`}
            >
              <Icone
                nome={p.situacao === "OK" ? "check" : "alerta"}
                tamanho={20}
              />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-ink text-sm leading-5 font-semibold">
                {n + 1}. {p.titulo}
                <span className="text-ink-3 ml-2 font-normal">
                  {p.situacao === "OK"
                    ? "em ordem"
                    : p.situacao === "ATENCAO"
                      ? "atenção"
                      : "pendente"}
                </span>
              </h2>
              <p className="text-ink-2 mt-0.5 text-sm leading-5">
                {p.situacao === "OK" ? primeiraFrase(p.detalhe) : p.detalhe}
              </p>
              {p.acao && p.situacao !== "OK" && (
                <Link
                  href={p.acao.rota}
                  className="text-accent inline-flex min-h-11 items-center text-sm leading-5 font-semibold underline underline-offset-2"
                >
                  {p.acao.rotulo}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>

      {podeFechar ? (
        <FecharSemana
          semana={f.periodo.primeiroDia}
          situacao={
            f.situacao === "FECHADA"
              ? "FECHADA"
              : f.situacao === "EM_ANDAMENTO"
                ? "EM_ANDAMENTO"
                : f.situacao === "REABERTA"
                  ? "REABERTA"
                  : "ABERTA"
          }
          estimado={a.tipo !== "REAL"}
          travado={travado || a.tipo === "INDISPONIVEL"}
        />
      ) : (
        <p className="text-ink-2 text-sm leading-5">
          Seu perfil não aprova o fechamento.
        </p>
      )}

      {f.revisoes.length > 0 && (
        <section className="border-line rounded-xl border">
          <h2 className="text-ink border-line border-b px-4 py-3 text-sm leading-5 font-semibold">
            Histórico
          </h2>
          <ol className="divide-line divide-y">
            {f.revisoes.map((r, n) => (
              <li
                key={n}
                className="flex flex-wrap items-baseline gap-x-3 px-4 py-2 text-sm leading-5"
              >
                <span className="text-ink-3 tabular-nums">
                  {dataHora.format(new Date(r.quando))}
                </span>
                <span className="text-ink font-medium">
                  {r.acao === "FECHOU"
                    ? "Fechou"
                    : r.acao === "REABRIU"
                      ? "Reabriu"
                      : "Fechou de novo"}{" "}
                  (versão {r.versao})
                </span>
                <span className="text-ink-2 tabular-nums">
                  {r.cmv === null ? "—" : moeda(r.cmv)}
                  {r.percentualBps !== null &&
                    ` · ${percentualDe(r.percentualBps)}%`}
                </span>
                <span className="text-ink-3">{r.quem ?? "—"}</span>
                {r.motivo && (
                  <span className="text-ink-2 basis-full">
                    Motivo: {r.motivo}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
