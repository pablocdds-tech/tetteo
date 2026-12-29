import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { diaDeslocado, horarioBrasilia } from "@/connectors/saipos/tempo";
import { Botao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import {
  RelatorioLancamentos,
  RelatorioVendas,
} from "@/modules/analytics/components/relatorios-vendas";
import {
  MAX_DIAS_RELATORIO,
  MODALIDADES,
  periodoRelatorio,
  SECOES,
  SEM_CANAL,
  type Secao,
} from "@/modules/analytics/schemas/relatorios";
import {
  consultarLancamentos,
  consultarRelatorio,
  podeVerLancamentos,
} from "@/modules/analytics/services/relatorios";

const campo =
  "border-line-2 bg-surface mt-1 block min-h-11 w-full rounded-md border px-3 py-2";
const dia = (d: string) => d.split("-").reverse().join("/");

export default async function Relatorios({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "analytics.ver")) notFound();
  const recebidos = await searchParams;
  const texto = (nome: string) => {
    const valor = recebidos[nome];
    return typeof valor === "string" && valor ? valor : undefined;
  };
  const ontem = diaDeslocado(horarioBrasilia().slice(0, 10), -1);
  const de = texto("de") ?? diaDeslocado(ontem, -6),
    ate = texto("ate") ?? ontem;
  const verLancamentos = podeVerLancamentos(contexto);
  const pedida = texto("secao") as Secao | undefined;
  const secao: Secao =
    pedida &&
    Object.hasOwn(SECOES, pedida) &&
    (pedida !== "lancamentos" || verLancamentos)
      ? pedida
      : "valores";
  const filtros = {
    turno: texto("turno"),
    canal: texto("canal"),
    modalidade: texto("modalidade"),
  };
  let erro: string | null = null;
  try {
    periodoRelatorio(de, ate);
  } catch {
    erro = `Período inválido. Informe datas em ordem, com até ${MAX_DIAS_RELATORIO} dias.`;
  }
  const vendas =
    !erro && secao !== "lancamentos"
      ? await consultarRelatorio(contexto, secao, de, ate, filtros)
      : null;
  const lancamentos =
    !erro && secao === "lancamentos"
      ? await consultarLancamentos(contexto, de, ate)
      : null;
  const endereco = (s: Secao) =>
    `/analytics/relatorios?${new URLSearchParams(
      Object.entries({ secao: s, de, ate, ...filtros }).filter(
        (e): e is [string, string] => !!e[1],
      ),
    )}`;
  const opcoes = vendas?.opcoes ?? { turnos: [], canais: [] };

  return (
    <div className="mx-auto flex w-full max-w-[var(--width-data)] min-w-0 flex-col gap-4">
      <CabecalhoDePagina
        titulo="Relatórios"
        contexto={contexto.unidadeAtiva?.nome ?? "Unidades autorizadas"}
      />
      <nav
        aria-label="Seções do relatório"
        className="border-line flex gap-1 overflow-x-auto border-b"
      >
        {(Object.keys(SECOES) as Secao[])
          .filter((s) => s !== "lancamentos" || verLancamentos)
          .map((s) => (
            <Link
              key={s}
              href={endereco(s)}
              aria-current={s === secao ? "page" : undefined}
              className={`flex min-h-11 items-center border-b-2 px-3 text-sm whitespace-nowrap ${
                s === secao
                  ? "border-accent text-ink font-semibold"
                  : "text-ink-3 hover:text-ink border-transparent"
              }`}
            >
              {SECOES[s]}
            </Link>
          ))}
      </nav>
      <form className="bg-surface border-line grid items-end gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input type="hidden" name="secao" value={secao} />
        <label className="text-sm">
          De
          <input
            type="date"
            name="de"
            defaultValue={de}
            required
            className={campo}
          />
        </label>
        <label className="text-sm">
          Até
          <input
            type="date"
            name="ate"
            defaultValue={ate}
            required
            className={campo}
          />
        </label>
        {secao !== "lancamentos" && (
          <>
            <label className="text-sm">
              Turno
              <select
                name="turno"
                defaultValue={filtros.turno ?? ""}
                className={campo}
              >
                <option value="">Todos</option>
                {opcoes.turnos.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Canal
              <select
                name="canal"
                defaultValue={filtros.canal ?? ""}
                className={campo}
              >
                <option value="">Todos</option>
                {opcoes.canais.map((c) => (
                  <option key={c}>{c}</option>
                ))}
                <option value={SEM_CANAL}>Não informado</option>
              </select>
            </label>
            <label className="text-sm">
              Atendimento
              <select
                name="modalidade"
                defaultValue={filtros.modalidade ?? ""}
                className={campo}
              >
                <option value="">Todos</option>
                {Object.entries(MODALIDADES).map(([valor, nome]) => (
                  <option key={valor} value={valor}>
                    {nome}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <Botao type="submit">Consultar</Botao>
      </form>
      <p className="text-ink-3 text-sm">
        {secao === "lancamentos"
          ? "Datas de vencimento dos lançamentos na Saipos."
          : "Datas do turno da Saipos: uma venda às 00h30 conta no dia em que a operação começou."}{" "}
        <Link
          href="/analytics/sincronizacao"
          className="text-accent underline underline-offset-2"
        >
          Ver sincronização
        </Link>
      </p>
      {erro && (
        <p role="alert" className="text-bad text-sm">
          {erro}
        </p>
      )}
      {vendas && secao !== "lancamentos" && (
        <RelatorioVendas
          dados={vendas}
          secao={secao}
          apoio={`${dia(de)} a ${dia(ate)}`}
        />
      )}
      {lancamentos && <RelatorioLancamentos dados={lancamentos} />}
    </div>
  );
}
