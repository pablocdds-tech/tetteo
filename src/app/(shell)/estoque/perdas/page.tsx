import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Vazio } from "@/design-system/vazio";
import { emReais, percentualDe } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade } from "@/lib/numero";
import { sigla } from "@/lib/unidades";
import { AvisoUnidade } from "@/modules/estoque/components/aviso-unidade";
import { ROTULO_MOVIMENTO } from "@/modules/estoque/schemas/movimentos";
import type { GrupoDePerdas } from "@/modules/estoque/schemas/perdas";
import {
  calendarioDaLoja,
  listarMovimentos,
  resumoDePerdas,
} from "@/modules/estoque/services/movimentos";
import { mesDe, semanaDe } from "@/server/cmv/periodo";

/**
 * PERDAS — quanto a loja jogou fora, e por quê.
 *
 * O total vem primeiro, e logo abaixo os cortes que explicam: motivo, produto,
 * tipo, lugar e dia. A semana é o período padrão, porque é nela que dá tempo
 * de agir; o mês fica a um toque.
 *
 * Os períodos são os da OPERAÇÃO (fuso da loja, dia virando na hora de corte,
 * semana começando no dia configurado) — os mesmos do CMV, para a perda da
 * madrugada de segunda cair no domingo aqui e lá.
 */
export default async function PaginaPerdas({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "estoque.ver")) notFound();

  if (!contexto.unidadeAtiva) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <CabecalhoDePagina titulo="Perdas" />
        <AvisoUnidade acao="Registrar perda" />
      </div>
    );
  }

  const { periodo: pedido } = await searchParams;
  const noMes = pedido === "mes";
  const verCustos = pode(contexto, "estoque.custos");
  const podeRegistrar = pode(contexto, "estoque.contar");

  const calendario = await calendarioDaLoja(contexto.unidadeAtiva.id);
  const agora = new Date();
  const periodo = noMes
    ? mesDe(agora, calendario)
    : semanaDe(agora, calendario);

  const [resumo, recentes] = await Promise.all([
    verCustos
      ? resumoDePerdas(contexto, periodo.inicio, periodo.fim)
      : Promise.resolve(null),
    listarMovimentos(contexto, {
      tipos: ["PERDA", "QUEBRA", "CONSUMO_INTERNO", "DOACAO"],
      de: periodo.inicio,
      limite: 30,
    }),
  ]);

  const quando = new Intl.DateTimeFormat("pt-BR", {
    timeZone: calendario.fuso,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const diaDaSemana = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });

  const aba = (ativa: boolean) =>
    `focus-visible:outline-accent inline-flex min-h-11 items-center rounded-md px-4 text-sm leading-5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-9 ${
      ativa
        ? "bg-accent-sub text-accent"
        : "text-ink-2 hover:bg-surface-2 hover:text-ink"
    }`;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <CabecalhoDePagina
        titulo="Perdas"
        contexto={`${periodo.rotulo} · ${contexto.unidadeAtiva.nome}`}
        controles={
          <nav
            aria-label="Período"
            className="border-line bg-surface flex gap-1 rounded-lg border p-1"
          >
            <Link
              href="/estoque/perdas"
              aria-current={!noMes ? "page" : undefined}
              className={aba(!noMes)}
            >
              Semana
            </Link>
            <Link
              href="/estoque/perdas?periodo=mes"
              aria-current={noMes ? "page" : undefined}
              className={aba(noMes)}
            >
              Mês
            </Link>
          </nav>
        }
        acao={
          podeRegistrar ? (
            <Link
              href="/estoque/perdas/nova"
              className={`${estiloDeBotao("primario")} max-md:h-11`}
            >
              Registrar perda
            </Link>
          ) : undefined
        }
      />

      {/* O que mora ao lado das perdas e não tem lugar no menu: o cadastro
          dos motivos e os lotes que estão para vencer. */}
      <nav
        aria-label="Relacionado a perdas"
        className="-my-3 flex flex-wrap gap-x-5"
      >
        <Link
          href="/estoque/validades"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Validades
        </Link>
        <Link
          href="/estoque/perdas/motivos"
          className="text-accent focus-visible:outline-accent inline-flex min-h-11 items-center rounded-sm text-sm leading-5 font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          Motivos de perda
        </Link>
      </nav>

      {resumo && (
        <>
          <Cartao className="p-4 md:p-5">
            <p className="text-ink-3 text-xs leading-[18px] font-semibold tracking-wide uppercase">
              Perdido {noMes ? "no mês" : "na semana"}
            </p>
            <p className="text-ink mt-1 text-[34px] leading-10 font-semibold tabular-nums">
              {formatarMoeda(emReais(resumo.totalCentavos))}
            </p>
            <p className="text-ink-2 mt-1 text-sm leading-5">
              {resumo.registros === 0
                ? "Nenhuma perda registrada no período."
                : `${resumo.registros} ${resumo.registros === 1 ? "registro" : "registros"}, pelo custo médio do dia de cada um.`}
              {resumo.semCusto > 0 &&
                ` ${resumo.semCusto} ${resumo.semCusto === 1 ? "é de insumo" : "são de insumos"} sem custo cadastrado e não ${resumo.semCusto === 1 ? "entra" : "entram"} no valor.`}
            </p>
          </Cartao>

          {resumo.registros > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              <Grupo titulo="Por motivo" grupos={resumo.porMotivo} />
              <Grupo
                titulo="Por produto"
                grupos={resumo.porProduto}
                apoio={(g) => {
                  const p = resumo.porProduto.find((x) => x.chave === g.chave);
                  return p
                    ? `${formatarQuantidade(p.milesimos / 1000)} ${p.unidade}`
                    : undefined;
                }}
              />
              <Grupo titulo="Por tipo" grupos={resumo.porTipo} />
              <Grupo titulo="Por lugar" grupos={resumo.porLugar} />
              <Grupo
                titulo="Por dia"
                grupos={resumo.porDia.map((g) => ({
                  ...g,
                  rotulo: diaDaSemana.format(new Date(`${g.chave}T12:00:00Z`)),
                }))}
              />
            </div>
          )}
        </>
      )}

      <Cartao como="section">
        <TituloDeSecao
          apoio={
            verCustos
              ? undefined
              : "As quantidades do período. Os valores aparecem para quem pode ver custos."
          }
        >
          Registros do período
        </TituloDeSecao>
        {recentes.length === 0 ? (
          <Vazio
            tom="bom"
            titulo="Nada perdido neste período"
            explicacao="Quando algo vencer, cair ou for consumido pela equipe, registre na hora: leva três toques, e é o que separa perda de sumiço na contagem."
            acao={
              podeRegistrar ? (
                <Link
                  href="/estoque/perdas/nova"
                  className={`${estiloDeBotao("secundario")} max-md:h-11`}
                >
                  Registrar perda
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-line divide-y">
            {recentes.map((m) => (
              <li
                key={m.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-3"
              >
                <span className="min-w-0 flex-1 basis-56">
                  <span className="text-ink block text-sm leading-5 font-medium">
                    {formatarQuantidade(m.quantidade)} {sigla(m.unidade)} de{" "}
                    {m.insumo}
                  </span>
                  <span className="text-ink-3 block text-xs leading-[18px]">
                    {ROTULO_MOVIMENTO[m.tipo]} · {m.local}
                    {m.motivo ? ` · ${m.motivo}` : " · sem motivo"}
                  </span>
                </span>
                <span className="text-ink-2 flex-none text-right text-sm leading-5 tabular-nums">
                  {verCustos && (
                    <span className="text-ink block font-semibold">
                      {formatarMoeda(m.valor)}
                    </span>
                  )}
                  <span className="text-ink-3 block text-xs leading-[18px]">
                    {quando.format(m.ocorridoEm)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}

function Grupo({
  titulo,
  grupos,
  apoio,
}: {
  titulo: string;
  grupos: GrupoDePerdas[];
  apoio?: (grupo: GrupoDePerdas) => string | undefined;
}) {
  // Os oito maiores: depois disso a lista vira ruído, e o total já está acima.
  const visiveis = grupos.slice(0, 8);
  const resto = grupos.length - visiveis.length;

  return (
    <Cartao como="section">
      <TituloDeSecao>{titulo}</TituloDeSecao>
      <ul className="divide-line divide-y">
        {visiveis.map((g) => (
          <li
            key={g.chave}
            className="flex items-baseline justify-between gap-4 px-4 py-2.5"
          >
            <span className="min-w-0">
              <span className="text-ink block text-sm leading-5 break-words">
                {g.rotulo}
              </span>
              {apoio?.(g) && (
                <span className="text-ink-3 block text-xs leading-[18px] tabular-nums">
                  {apoio(g)}
                </span>
              )}
            </span>
            <span className="flex-none text-right tabular-nums">
              <span className="text-ink block text-sm leading-5 font-semibold">
                {formatarMoeda(emReais(g.centavos))}
              </span>
              {g.participacaoBps !== null && (
                <span className="text-ink-3 block text-xs leading-[18px]">
                  {percentualDe(g.participacaoBps)}%
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {resto > 0 && (
        <p className="text-ink-3 border-line border-t px-4 py-2.5 text-xs leading-[18px]">
          e mais {resto} {resto === 1 ? "linha menor" : "linhas menores"}.
        </p>
      )}
    </Cartao>
  );
}
