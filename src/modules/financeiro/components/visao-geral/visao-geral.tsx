import Link from "next/link";
import type { ReactNode } from "react";

import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Icone } from "@/design-system/icones";
import { Vazio } from "@/design-system/vazio";

import type { Total } from "../../schemas/visao-geral";
import type { DadosDaVisaoGeral } from "../../services/visao-geral";
import { comFiltros, formatarDia, moedaDeCentavos, plural } from "../formatos";

/**
 * A VISÃO GERAL DO FINANCEIRO.
 *
 * Uma pergunta por bloco, na ordem em que o dono pergunta: quanto tenho, o
 * que já venceu, o que vence hoje, o que vem em 7 e 30 dias, o que tenho a
 * receber, quando o caixa aperta, o que está mal cadastrado.
 *
 * Cada número é um LINK para a lista de lançamentos já filtrada pelo mesmo
 * recorte — o total e a lista são a mesma conta, feita no mesmo lugar.
 *
 * Dado desconhecido é "—" com o motivo, nunca "R$ 0,00": zero é um fato.
 *
 * `cmv` é o ponto de encaixe do cartão de CMV (calculado fora do Financeiro).
 */
export function VisaoGeral({
  dados,
  cmv,
}: {
  dados: DadosDaVisaoGeral;
  cmv?: ReactNode;
}) {
  const { visao, saldo, pendencias } = dados;
  const empresa = dados.empresas.find((e) => e.id === dados.empresaId) ?? null;
  const lista = (filtros: Record<string, string>) =>
    comFiltros("/financeiro/lancamentos", {
      ...filtros,
      empresaId: dados.empresaId,
    });
  const ate7 = formatarDia(visao.projecao.dias[7].dia);
  const ate30 = formatarDia(visao.projecao.dias[30].dia);

  if (dados.primeiroUso)
    return (
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
        <CabecalhoDePagina
          titulo="Financeiro"
          contexto={`Visão geral · ${dados.unidade}`}
        />
        <Cartao>
          <Vazio
            icone="moeda"
            titulo="Cadastre uma conta para começar"
            explicacao="Com a empresa (CNPJ) e uma conta bancária ou caixa cadastradas, esta tela passa a mostrar o saldo disponível, o que vence e o caixa projetado."
            acao={
              <Link
                href="/financeiro/contas"
                className={estiloDeBotao("primario")}
              >
                Cadastrar empresa e conta
              </Link>
            }
          />
        </Cartao>
        {cmv}
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <CabecalhoDePagina
        titulo="Financeiro"
        contexto={`Visão geral · ${dados.unidade} · hoje, ${formatarDia(dados.hoje, "semana")}`}
        acao={
          dados.permissoes.editar ? (
            <Link
              href="/financeiro/lancamentos/novo"
              className={`${estiloDeBotao("primario")} max-md:h-11`}
            >
              <Icone nome="mais" tamanho={16} />
              Novo lançamento
            </Link>
          ) : undefined
        }
      />

      {dados.empresas.length > 0 && (
        <nav aria-label="Perímetro" className="flex flex-wrap gap-2">
          {[{ id: "", nome: "Consolidado" }, ...dados.empresas].map((e) => {
            const ativo = e.id === dados.empresaId;
            return (
              <Link
                key={e.id || "consolidado"}
                href={comFiltros("/financeiro", { empresaId: e.id })}
                aria-current={ativo ? "true" : undefined}
                className={`focus-visible:outline-accent inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-3 md:min-h-9 ${
                  ativo
                    ? "bg-accent-sub text-accent border-accent/25"
                    : "bg-surface text-ink-2 border-line-2 hover:bg-surface-2"
                }`}
              >
                {e.nome}
              </Link>
            );
          })}
        </nav>
      )}
      {empresa && pendencias.semEmpresa > 0 && (
        <p className="text-ink-3 text-sm">
          Recorte de {empresa.nome}:{" "}
          <Link
            className="text-accent font-semibold underline-offset-2 hover:underline"
            href="/financeiro/lancamentos?pendencia=sem-empresa"
          >
            {plural(
              pendencias.semEmpresa,
              "lançamento sem empresa fica",
              "lançamentos sem empresa ficam",
            )}{" "}
            de fora
          </Link>
          .
        </p>
      )}

      <section
        aria-label="Totais"
        className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
      >
        <Numero
          rotulo="Disponível"
          href="/financeiro/contas"
          valor={
            saldo.centavos === null ? null : moedaDeCentavos(saldo.centavos)
          }
          tom={
            saldo.centavos !== null && saldo.centavos < 0 ? "ruim" : "neutro"
          }
          apoio={
            saldo.falta === "restrito"
              ? "Saldo restrito ao diretor"
              : saldo.falta === "sem-conta"
                ? empresa
                  ? "Nenhuma conta ativa nesta empresa"
                  : "Falta cadastrar uma conta"
                : saldo.falta === "so-compensacao"
                  ? "Só há contas de compensação"
                  : `Soma de ${plural(
                      saldo.contas!.filter((c) => !c.compensacao).length,
                      "conta",
                      "contas",
                    )}, hoje`
          }
        />
        <Numero
          rotulo="A pagar vencido"
          href={lista({ recorte: "vencidos", direcao: "PAGAR" })}
          valor={moedaDeCentavos(visao.pagar.vencido.centavos)}
          tom={visao.pagar.vencido.quantidade ? "ruim" : "ok"}
          apoio={
            visao.pagar.vencido.quantidade
              ? `${plural(visao.pagar.vencido.quantidade, "conta vencida", "contas vencidas")}`
              : "Nada vencido"
          }
        />
        <Numero
          rotulo="A pagar hoje"
          href={lista({ recorte: "hoje", direcao: "PAGAR" })}
          valor={moedaDeCentavos(visao.pagar.hoje.centavos)}
          tom={visao.pagar.hoje.quantidade ? "aviso" : "neutro"}
          apoio={contas(visao.pagar.hoje, "vence hoje", "vencem hoje")}
        />
        <Numero
          rotulo="A pagar em 7 dias"
          href={lista({ recorte: "7dias", direcao: "PAGAR" })}
          valor={moedaDeCentavos(visao.pagar.seteDias.centavos)}
          apoio={`${contas(visao.pagar.seteDias)} · de amanhã a ${ate7}`}
        />
        <Numero
          rotulo="A pagar em 30 dias"
          href={lista({ recorte: "30dias", direcao: "PAGAR" })}
          valor={moedaDeCentavos(visao.pagar.trintaDias.centavos)}
          apoio={`${contas(visao.pagar.trintaDias)} · até ${ate30}, inclui os 7 dias`}
        />
        <div className="bg-surface border-line flex flex-col rounded-lg border">
          <h2 className="text-ink-2 px-4 pt-3 text-sm leading-5 font-semibold">
            A receber
          </h2>
          <Link
            href={lista({ recorte: "vencidos", direcao: "RECEBER" })}
            className="hover:bg-surface-2 focus-visible:outline-accent flex min-h-11 flex-wrap items-baseline justify-between gap-x-2 px-4 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <span className="text-ink-3 text-xs">
              {visao.receber.vencido.quantidade ? "Atrasado" : "Nada atrasado"}
            </span>
            <span
              className={`text-base font-semibold tabular-nums ${visao.receber.vencido.quantidade ? "text-warn" : "text-ink"}`}
            >
              {moedaDeCentavos(visao.receber.vencido.centavos)}
            </span>
          </Link>
          <Link
            href={lista({ recorte: "7dias", direcao: "RECEBER" })}
            className="hover:bg-surface-2 focus-visible:outline-accent border-line flex min-h-11 flex-wrap items-baseline justify-between gap-x-2 rounded-b-lg border-t px-4 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <span className="text-ink-3 text-xs">Em 7 dias</span>
            <span className="text-base font-semibold tabular-nums">
              {moedaDeCentavos(visao.receber.seteDias.centavos)}
            </span>
          </Link>
        </div>
      </section>

      {saldo.contas && saldo.contas.length > 0 && (
        <details className="bg-surface border-line group rounded-lg border">
          <summary className="focus-visible:outline-accent flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
            <span>
              Saldo por conta
              <span className="text-ink-3 font-normal">
                {" "}
                · {plural(saldo.contas.length, "conta", "contas")}
              </span>
            </span>
            <span className="text-ink-3 transition-transform group-open:rotate-180">
              <Icone nome="seta-baixo" tamanho={16} />
            </span>
          </summary>
          <ul className="divide-line border-line divide-y border-t">
            {saldo.contas.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="font-semibold">{c.nome}</span>
                  <span className="text-ink-3">
                    {" "}
                    · {c.empresa ?? "sem empresa vinculada"}
                    {c.titularidade === "PF" ? " · pessoa física" : ""}
                    {c.compensacao ? " · compensação (fora do disponível)" : ""}
                  </span>
                </span>
                <span
                  className={`ml-auto font-semibold tabular-nums ${c.centavos < 0 ? "text-bad" : ""}`}
                >
                  {moedaDeCentavos(c.centavos)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Projecao dados={dados} />

        <div className="flex min-w-0 flex-col gap-4">
          <Cartao como="section">
            <TituloDeSecao apoio="O que está incompleto ou parado">
              Pede atenção
            </TituloDeSecao>
            <ul className="divide-line divide-y">
              <Pendencia
                n={pendencias.vencidas}
                rotulo="Contas vencidas em aberto"
                href={lista({ recorte: "vencidos" })}
                tom="ruim"
              />
              <Pendencia
                n={pendencias.inter}
                rotulo="Transações do Inter sem conciliar"
                href="/financeiro/conciliacao"
                tom="aviso"
              />
              <Pendencia
                n={pendencias.semCategoria}
                rotulo="Lançamentos sem categoria"
                href={lista({ pendencia: "sem-categoria" })}
                tom="aviso"
              />
              {!empresa && (
                <Pendencia
                  n={pendencias.semEmpresa}
                  rotulo="Lançamentos sem empresa (CNPJ)"
                  href="/financeiro/lancamentos?pendencia=sem-empresa"
                  tom="aviso"
                />
              )}
              <Pendencia
                n={pendencias.notasSemConta}
                rotulo="Notas de entrada sem conta a pagar"
                href="/financeiro/compras"
                tom="aviso"
              />
            </ul>
          </Cartao>
          {cmv}
        </div>
      </div>
    </div>
  );
}

const contas = (t: Total, um = "conta", varios = "contas") =>
  t.quantidade ? plural(t.quantidade, um, varios) : "Nenhuma conta";

const TOM_DO_NUMERO = {
  neutro: "text-ink",
  ok: "text-ink",
  aviso: "text-warn",
  ruim: "text-bad",
};

/** Um total que é um link: o cartão inteiro leva à lista que o forma. */
function Numero({
  rotulo,
  valor,
  apoio,
  href,
  tom = "neutro",
}: {
  rotulo: string;
  valor: string | null;
  apoio: string;
  href: string;
  tom?: keyof typeof TOM_DO_NUMERO;
}) {
  return (
    <Link
      href={href}
      className="bg-surface border-line hover:bg-surface-2 focus-visible:outline-accent flex min-w-0 flex-col gap-0.5 rounded-lg border px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-3"
    >
      <h2 className="text-ink-2 text-sm leading-5 font-semibold">{rotulo}</h2>
      <p
        className={`text-[20px] leading-7 font-semibold tracking-tight tabular-nums ${valor === null ? "text-ink-3" : TOM_DO_NUMERO[tom]}`}
      >
        {valor ?? "—"}
      </p>
      <p
        className={`text-xs leading-[18px] ${tom === "ruim" && valor !== null ? "text-bad font-semibold" : tom === "ok" ? "text-ok font-semibold" : "text-ink-3"}`}
      >
        {apoio}
      </p>
    </Link>
  );
}

function Pendencia({
  n,
  rotulo,
  href,
  tom,
}: {
  n: number;
  rotulo: string;
  href: string;
  tom: "ruim" | "aviso";
}) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-surface-2 focus-visible:outline-accent flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <span className={n ? "text-ink" : "text-ink-3"}>{rotulo}</span>
        <span className="flex flex-none items-center gap-1">
          {n ? (
            <Etiqueta tom={tom}>{n}</Etiqueta>
          ) : (
            <span className="text-ink-3 text-xs">nenhum</span>
          )}
          <span className="text-ink-3">
            <Icone nome="seta-direita" tamanho={14} />
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * O caixa projetado, semana a semana, com o dia crítico em destaque.
 * É uma tabela, não um gráfico: o que importa aqui é o número e a data.
 */
function Projecao({ dados }: { dados: DadosDaVisaoGeral }) {
  const { projecao } = dados.visao;
  const temSaldo = dados.saldo.centavos !== null;
  const negativo = projecao.primeiroNegativo;
  const menor = projecao.menorSaldo;
  const diaCritico = negativo
    ? projecao.dias.find((d) => d.dia === negativo.dia)
    : null;
  return (
    <Cartao como="section" className="min-w-0">
      <TituloDeSecao apoio="Saldo de hoje + recebimentos previstos − pagamentos previstos">
        Caixa projetado · próximos 30 dias
      </TituloDeSecao>

      <div className="border-line grid gap-x-6 gap-y-2 border-b px-4 py-3 sm:grid-cols-2">
        <div>
          <p className="text-ink-3 text-xs">Primeiro dia com saldo negativo</p>
          {!temSaldo ? (
            <p className="text-ink-3 text-base font-semibold">
              — <span className="text-sm font-normal">sem saldo conhecido</span>
            </p>
          ) : negativo ? (
            <p className="text-bad text-base font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Icone nome="alerta" tamanho={16} />
                {formatarDia(negativo.dia, "semana")}
              </span>{" "}
              <span className="tabular-nums">
                · {moedaDeCentavos(negativo.saldo)}
              </span>
            </p>
          ) : (
            <p className="text-ok text-base font-semibold">
              Não fica negativo em 30 dias
            </p>
          )}
          {diaCritico && (
            <p className="text-ink-3 text-xs">
              Nesse dia saem {moedaDeCentavos(diaCritico.saidas)} e entram{" "}
              {moedaDeCentavos(diaCritico.entradas)}.
            </p>
          )}
        </div>
        <div>
          <p className="text-ink-3 text-xs">Menor saldo do período</p>
          <p
            className={`text-base font-semibold tabular-nums ${!menor ? "text-ink-3" : menor.saldo < 0 ? "text-bad" : "text-ink"}`}
          >
            {menor
              ? `${moedaDeCentavos(menor.saldo)} · ${formatarDia(menor.dia, "semana")}`
              : "—"}
          </p>
          {!temSaldo && (
            <p className="text-ink-3 text-xs">
              {dados.saldo.falta === "restrito"
                ? "O saldo é restrito ao diretor; abaixo, só o movimento previsto."
                : "Falta uma conta com saldo; abaixo, só o movimento previsto."}
            </p>
          )}
        </div>
      </div>

      <table className="w-full text-sm">
        <caption className="sr-only">
          Caixa projetado por semana: recebimentos, pagamentos e saldo ao fim de
          cada semana
        </caption>
        <thead className="text-ink-3 text-xs">
          <tr className="border-line border-b">
            <th scope="col" className="px-4 py-2 text-left font-semibold">
              Semana
            </th>
            <th
              scope="col"
              className="px-2 py-2 text-right font-semibold max-sm:hidden"
            >
              Recebimentos
            </th>
            <th
              scope="col"
              className="px-2 py-2 text-right font-semibold max-sm:hidden"
            >
              Pagamentos
            </th>
            <th scope="col" className="px-4 py-2 text-right font-semibold">
              Saldo ao fim
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {projecao.semanas.map((s) => (
            <tr key={s.de} className={s.critica ? "bg-bad-sub/50" : ""}>
              <th scope="row" className="px-4 py-2 text-left font-normal">
                <span className="font-semibold tabular-nums">
                  {formatarDia(s.de)}
                  {s.ate !== s.de && ` a ${formatarDia(s.ate)}`}
                </span>
                {s.critica && negativo && (
                  <span className="text-bad block text-xs font-semibold">
                    Fica negativo em {formatarDia(negativo.dia, "semana")}
                  </span>
                )}
                <span className="text-ink-3 block text-xs tabular-nums sm:hidden">
                  + {moedaDeCentavos(s.entradas)} · −{" "}
                  {moedaDeCentavos(s.saidas)}
                </span>
              </th>
              <td className="text-ok px-2 py-2 text-right tabular-nums max-sm:hidden">
                {s.entradas ? moedaDeCentavos(s.entradas) : "—"}
              </td>
              <td className="px-2 py-2 text-right tabular-nums max-sm:hidden">
                {s.saidas ? moedaDeCentavos(s.saidas) : "—"}
              </td>
              <td
                className={`px-4 py-2 text-right font-semibold tabular-nums ${s.saldoFinal === null ? "text-ink-3" : s.saldoFinal < 0 ? "text-bad" : ""}`}
              >
                {s.saldoFinal === null ? "—" : moedaDeCentavos(s.saldoFinal)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="text-ink-3 border-line border-t px-4 py-2 text-xs leading-[18px]">
        {projecao.vencidoConsiderado > 0
          ? `O a pagar vencido (${moedaDeCentavos(projecao.vencidoConsiderado)}) entra como saída de hoje. `
          : ""}
        {projecao.atrasadoIgnorado > 0
          ? `O a receber atrasado (${moedaDeCentavos(projecao.atrasadoIgnorado)}) não entra na projeção. `
          : ""}
        Previsto é o que está lançado em aberto; vendas futuras não entram.
      </p>
    </Cartao>
  );
}
