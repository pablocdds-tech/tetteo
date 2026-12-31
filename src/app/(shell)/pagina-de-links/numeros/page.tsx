import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Tabela } from "@/design-system/tabela";
import { criarParceiroAcao, encerrarParceiroAcao } from "@/modules/links/acoes";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { Texto } from "@/modules/links/components/painel/campos";
import { Copiar } from "@/modules/links/components/painel/copiar";
import { consultarNumeros } from "@/modules/links/services/numeros";

const PERIODOS = [
  ["1", "Hoje"],
  ["7", "7 dias"],
  ["30", "30 dias"],
  ["90", "90 dias"],
];
const n = (v: number) => v.toLocaleString("pt-BR");
const dia = (v: string) => v.split("-").reverse().join("/");

function Comparado({ agora, antes }: { agora: number; antes: number }) {
  return (
    <span className="text-ink-3 text-sm tabular-nums">
      {agora === antes ? "igual ao" : `${n(antes)} no`} período anterior
    </span>
  );
}

export default async function Numeros({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para ver os números da página dela.
      </p>
    );
  const q = await searchParams;
  const um = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined;
  const { periodo, atual, anterior, parceiros } = await consultarNumeros(ctx, {
    dias: um(q.dias),
    de: um(q.de),
    ate: um(q.ate),
  });
  const podeEditar = pode(ctx, "links.editar");
  const base = process.env.APP_LINKS_URL?.trim().replace(/\/$/, "") ?? "";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Números"
        contexto={`De ${dia(periodo.de)} a ${dia(periodo.ate)}`}
      />
      <div className="flex flex-wrap items-end gap-3">
        <nav aria-label="Período" className="flex flex-wrap gap-2">
          {PERIODOS.map(([valor, rotulo]) => (
            <Link
              key={valor}
              href={`/pagina-de-links/numeros?dias=${valor}`}
              aria-current={periodo.dias === valor ? "page" : undefined}
              className={estiloDeBotao(
                periodo.dias === valor ? "primario" : "secundario",
                "pequeno",
              )}
            >
              {rotulo}
            </Link>
          ))}
        </nav>
        <form
          key={`${periodo.de}${periodo.ate}`}
          className="flex flex-wrap items-end gap-2"
        >
          <div className="w-40">
            <Texto nome="de" rotulo="De" tipo="date" valor={periodo.de} />
          </div>
          <div className="w-40">
            <Texto nome="ate" rotulo="Até" tipo="date" valor={periodo.ate} />
          </div>
          <button className={estiloDeBotao("secundario", "medio")}>Ver</button>
        </form>
      </div>

      <Cartao como="section" className="p-4">
        <h2 className="text-[15px] font-semibold">Do link até o pedido</h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          {(
            [
              ["Visitas", atual.visitas, anterior.visitas],
              ["Toques para pedir", atual.pedir, anterior.pedir],
              ["Toques no WhatsApp", atual.whatsapp, anterior.whatsapp],
            ] as const
          ).map(([rotulo, agora, antes]) => (
            <div key={rotulo} className="flex flex-col">
              <dt className="text-ink-3 text-sm">{rotulo}</dt>
              <dd className="flex flex-col">
                <span className="text-2xl font-semibold tabular-nums">
                  {n(agora)}
                </span>
                <Comparado agora={agora} antes={antes} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-ink-2 mt-4 text-sm">
          {atual.aCadaCem === null
            ? "Ainda não houve visitas neste período."
            : `A cada 100 visitas, ${n(atual.aCadaCem)} toques para pedir.`}
          {atual.reservas > 0 &&
            ` ${n(atual.reservas)} ${atual.reservas === 1 ? "reserva feita" : "reservas feitas"} pela página.`}
        </p>
        <p className="text-ink-3 mt-1 text-sm">
          São toques, não pessoas nem vendas: o pedido é fechado no cardápio.
        </p>
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Quem trouxe a visita e o quanto ela rende.">
          De onde vêm
        </TituloDeSecao>
        <Tabela
          legenda="Visitas por origem"
          linhas={atual.origens}
          chaveDaLinha={(o) => o.origem || "sem-origem"}
          vazio={
            <p className="text-ink-3 p-4 text-sm">
              Nada neste período. As origens aparecem com as próximas visitas.
            </p>
          }
          colunas={[
            {
              chave: "nome",
              titulo: "Origem",
              principal: true,
              celula: (o) => o.nome,
            },
            {
              chave: "visitas",
              titulo: "Visitas",
              numerica: true,
              celula: (o) => n(o.visitas),
            },
            {
              chave: "pedir",
              titulo: "Toques para pedir",
              numerica: true,
              celula: (o) => n(o.pedir),
            },
            {
              chave: "whatsapp",
              titulo: "WhatsApp",
              numerica: true,
              celula: (o) => n(o.whatsapp),
            },
            {
              chave: "cem",
              titulo: "Pedir a cada 100",
              numerica: true,
              celula: (o) => (o.aCadaCem === null ? "-" : n(o.aCadaCem)),
            },
          ]}
        />
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Vitrine e botões, do mais tocado ao menos.">
          O que mais chama atenção
        </TituloDeSecao>
        <Tabela
          legenda="Toques por item"
          linhas={atual.itens}
          chaveDaLinha={(i) => i.id}
          vazio={
            <p className="text-ink-3 p-4 text-sm">
              Nenhum toque na vitrine ou nos botões neste período.
            </p>
          }
          colunas={[
            {
              chave: "nome",
              titulo: "Item",
              principal: true,
              celula: (i) => i.nome,
            },
            { chave: "onde", titulo: "Onde", celula: (i) => i.onde },
            {
              chave: "total",
              titulo: "Toques",
              numerica: true,
              celula: (i) => n(i.total),
            },
          ]}
        />
      </Cartao>

      <Cartao como="section">
        <TituloDeSecao apoio="Um link para cada influenciador, parceiro ou campanha. Os números de cada um aparecem em De onde vêm.">
          Links de parceiros
        </TituloDeSecao>
        <div className="flex flex-col gap-4 p-4">
          {parceiros.length > 0 && (
            <ul className="divide-line divide-y">
              {parceiros.map((p) => {
                const link = `${base}/?o=${p.codigo}`;
                return (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center gap-2 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-48">
                      <b className="block text-sm font-semibold">{p.nome}</b>
                      <span className="text-ink-3 text-sm break-all">
                        {link}
                      </span>
                    </div>
                    {base && <Copiar texto={link} rotulo="Copiar link" />}
                    {podeEditar && (
                      <AcaoRapida
                        acao={encerrarParceiroAcao}
                        campos={{ id: p.id }}
                        rotulo="Encerrar"
                        peso="fantasma"
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!base && (
            <p className="text-ink-3 text-sm">
              O endereço completo aparece quando a página do Tetteo estiver no
              endereço público.
            </p>
          )}
          {podeEditar && (
            <AcaoRapida
              key={parceiros.length}
              acao={criarParceiroAcao}
              rotulo="Criar link"
              tamanho="medio"
              className="flex flex-col items-start gap-3 sm:max-w-sm"
            >
              <Texto nome="nome" rotulo="Nome de quem vai divulgar" max={60} />
            </AcaoRapida>
          )}
        </div>
      </Cartao>
    </div>
  );
}
