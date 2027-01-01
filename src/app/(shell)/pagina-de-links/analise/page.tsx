import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { analisarPaginaAcao } from "@/modules/links/acoes";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { quando } from "@/modules/links/components/painel/quando";
import {
  situacaoDaNota,
  type Prioridade,
} from "@/modules/links/pagina/analise";
import { listarAnalises } from "@/modules/links/services/analise";

const PRIORIDADE: Record<Prioridade, string> = {
  alta: "Fazer primeiro",
  media: "Fazer depois",
  baixa: "Quando der",
};
const SITUACAO = {
  boa: { rotulo: "Boa", cor: "text-ok", fundo: "bg-ok" },
  atencao: { rotulo: "Pede atenção", cor: "text-warn", fundo: "bg-warn" },
  critica: { rotulo: "Precisa de cuidado", cor: "text-bad", fundo: "bg-bad" },
};

export default async function AnaliseDaPagina() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para analisar a página dela.
      </p>
    );
  const [ultima, ...anteriores] = await listarAnalises(ctx);
  const podeEditar = pode(ctx, "links.editar");
  const a = ultima?.resultado;
  const s = ultima && SITUACAO[situacaoDaNota(ultima.nota)];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Análise"
        contexto="Como a página está e o que fazer primeiro, pelos últimos 30 dias."
      />
      {podeEditar && (
        <AcaoRapida
          acao={analisarPaginaAcao}
          rotulo={ultima ? "Analisar de novo" : "Analisar a página"}
          peso="primario"
          tamanho="medio"
          className="flex flex-wrap items-center gap-3"
        />
      )}
      {!ultima && (
        <p className="text-ink-3 text-sm">
          Nenhuma análise ainda. Ela confere a montagem da página e, quando
          houver visitas, o que trava o pedido.
        </p>
      )}
      {ultima && a && s && (
        <>
          <Cartao como="section" className="flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <p className="flex items-baseline gap-1.5">
                <span
                  className={[
                    "text-4xl font-semibold tabular-nums",
                    s.cor,
                  ].join(" ")}
                >
                  {ultima.nota}
                </span>
                <span className="text-ink-3 text-sm">de 100</span>
              </p>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span
                  aria-hidden
                  className={["size-2.5 rounded-full", s.fundo].join(" ")}
                />
                {s.rotulo}
              </p>
            </div>
            <p className="max-w-prose text-base">{a.resumo}</p>
            {a.gargalo && (
              <div className="border-line border-t pt-3">
                <h2 className="text-sm font-semibold">O que mais trava</h2>
                <p className="text-ink-2 mt-1 max-w-prose text-sm">
                  {a.gargalo}
                </p>
              </div>
            )}
            <p className="text-ink-3 text-sm">
              {quando(ultima.criadaEm)}, por {ultima.pedidaPorNome}.{" "}
              {a.porIA
                ? "A nota vem de regras do Tetteo; o texto foi escrito por IA, confira antes de decidir."
                : "Feita só pelas regras do Tetteo, sem IA."}
              {!a.temMovimento &&
                " Com menos de 50 visitas no período, a nota fala só da montagem da página."}
            </p>
          </Cartao>

          <Cartao como="section">
            <TituloDeSecao
              apoio={
                a.achados.length
                  ? "Na ordem do que mais pesa na nota."
                  : undefined
              }
            >
              O que fazer
            </TituloDeSecao>
            {a.achados.length ? (
              <ul className="divide-line divide-y">
                {a.achados.map((x) => (
                  <li
                    key={x.id}
                    className="flex flex-wrap items-center gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1 basis-64">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-[15px] font-semibold">{x.titulo}</b>
                        <Etiqueta
                          tom={
                            x.prioridade === "alta"
                              ? "ruim"
                              : x.prioridade === "media"
                                ? "aviso"
                                : "neutro"
                          }
                        >
                          {PRIORIDADE[x.prioridade]}
                        </Etiqueta>
                      </div>
                      <p className="text-ink-2 mt-1 max-w-prose text-sm">
                        {x.comoFazer}
                      </p>
                    </div>
                    <Link
                      href={x.onde}
                      className={estiloDeBotao("secundario", "pequeno")}
                    >
                      Abrir
                      <span className="sr-only">: {x.titulo}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-3 p-4 text-sm">
                Nada pendente pelas regras. Volte quando houver mais visitas.
              </p>
            )}
          </Cartao>

          {a.fortes.length > 0 && (
            <Cartao como="section">
              <TituloDeSecao>O que já está bom</TituloDeSecao>
              <ul className="text-ink-2 list-disc space-y-1 p-4 pl-9 text-sm">
                {a.fortes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </Cartao>
          )}
          {anteriores.length > 0 && (
            <Cartao como="section">
              <TituloDeSecao>Notas anteriores</TituloDeSecao>
              <ul className="divide-line divide-y">
                {anteriores.map((x) => (
                  <li
                    key={x.id}
                    className="flex justify-between gap-3 px-4 py-2 text-sm"
                  >
                    <span className="text-ink-2">{quando(x.criadaEm)}</span>
                    <b className="tabular-nums">{x.nota}</b>
                  </li>
                ))}
              </ul>
            </Cartao>
          )}
        </>
      )}
    </div>
  );
}
