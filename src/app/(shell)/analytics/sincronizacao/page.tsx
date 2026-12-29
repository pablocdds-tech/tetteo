import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { diaDeslocado, horarioBrasilia } from "@/connectors/saipos/tempo";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Tabela } from "@/design-system/tabela";
import { AtualizacaoAutomatica } from "@/modules/analytics/components/atualizacao-automatica";
import { consultarSincronizacao } from "@/modules/analytics/services/relatorios";
import { ImportarHistorico, Reprocessar, TestarConexao } from "./controles";

const dia = (d: string) => d.split("-").reverse().join("/");
const quando = (d: Date | null) =>
  d
    ? d.toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      })
    : "Ainda não ocorreu";
const TIPOS: Record<string, string> = {
  VENDAS: "Vendas",
  FINANCEIRO: "Financeiro",
};
const ESTADOS: Record<
  string,
  { nome: string; tom: "neutro" | "ok" | "aviso" | "ruim" | "info" }
> = {
  PENDENTE: { nome: "Na fila", tom: "neutro" },
  EXECUTANDO: { nome: "Importando", tom: "info" },
  CONCLUIDO: { nome: "Concluído", tom: "ok" },
  INCOMPLETO: { nome: "Incompleto", tom: "aviso" },
  ERRO: { nome: "Com erro", tom: "ruim" },
};

export default async function Sincronizacao() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!pode(contexto, "analytics.ver")) notFound();
  const { vinculos, historicos, recentes } =
    await consultarSincronizacao(contexto);
  const diretor = contexto.ehDiretor && !!contexto.unidadeAtiva;
  const vendasAtivas = process.env.SAIPOS_SYNC_ENABLED === "true",
    relatoriosAtivos =
      vendasAtivas && process.env.SAIPOS_REPORTS_ENABLED === "true",
    detalhesAtivos =
      vendasAtivas && process.env.SAIPOS_DETAILS_ENABLED === "true";
  const ontem = diaDeslocado(horarioBrasilia().slice(0, 10), -1);
  const pendentes = historicos.filter((p) => p.estado !== "CONCLUIDO").length;

  return (
    <div className="mx-auto flex w-full max-w-[var(--width-data)] min-w-0 flex-col gap-4">
      <CabecalhoDePagina
        titulo="Sincronização"
        contexto={contexto.unidadeAtiva?.nome ?? "Unidades autorizadas"}
      />
      <p className="text-ink-3 max-w-prose text-sm">
        O Tetteo só consulta a Saipos; nada é alterado no PDV. A Saipos avisa
        que os dados podem chegar até o dia seguinte.
      </p>
      <AtualizacaoAutomatica />
      {vinculos.length === 0 && (
        <Cartao className="p-4 text-sm">
          Nenhuma loja Saipos vinculada. O administrador precisa cadastrar o
          token, a loja e a unidade no servidor.
        </Cartao>
      )}
      {vinculos.map((v) => {
        const daUnidade = recentes.filter((r) => r.unidadeId === v.unidadeId);
        const linhas: {
          nome: string;
          ativa: boolean;
          sucesso: Date | null;
          detalhe: string;
          erro: string | null;
        }[] = [
          {
            nome: "Vendas e cancelamentos",
            ativa: vendasAtivas && v.habilitado,
            sucesso: v.ultimoSucessoEm,
            detalhe: v.coberturaDesde
              ? `${v.ultimaQuantidade} vendas conferidas na última rodada. Histórico contínuo desde ${dia(v.coberturaDesde)}.`
              : "Primeira importação pendente.",
            erro: v.ultimoErro,
          },
          {
            nome: "Itens e histórico de status",
            ativa: detalhesAtivos && v.habilitado,
            sucesso: v.detalhesSucessoEm,
            detalhe: "Produtos, sabores e tempo em cada status.",
            erro: v.detalhesErro,
          },
          {
            nome: "Taxas, entrega, mesa, pagamentos e financeiro",
            ativa: relatoriosAtivos && v.habilitado,
            sucesso: v.relatoriosSucessoEm,
            detalhe: daUnidade.length
              ? `${daUnidade
                  .map((r) => `${TIPOS[r.tipo]}: ${r.quantidade ?? 0}`)
                  .join(
                    " · ",
                  )} registros, turnos de ${dia(daUnidade[0].de)} a ${dia(daUnidade[0].ate)} e alterações recentes.`
              : "Primeira importação pendente.",
            erro:
              daUnidade
                .filter((r) => r.estado === "ERRO")
                .map((r) => `${TIPOS[r.tipo]}: ${r.mensagem}`)
                .join(" ") || null,
          },
        ];
        return (
          <Cartao como="section" key={v.id} className="overflow-hidden">
            <TituloDeSecao apoio="Horários de Brasília.">
              {v.unidade.nome}
            </TituloDeSecao>
            <dl className="divide-line divide-y">
              {linhas.map((l) => (
                <div
                  key={l.nome}
                  className="grid gap-x-6 gap-y-1 px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <dt className="font-medium">{l.nome}</dt>
                  <dd className="text-ink-2 md:text-right">
                    {l.ativa ? (
                      <>Último sucesso: {quando(l.sucesso)}</>
                    ) : (
                      <Etiqueta tom="aviso">Desligada no servidor</Etiqueta>
                    )}
                  </dd>
                  <dd className="text-ink-3 md:col-span-2">
                    {l.detalhe}
                    {l.erro && (
                      <span className="text-bad block">
                        A última tentativa falhou: {l.erro} Os dados anteriores
                        foram mantidos.
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {v.relatoriosPausaAte && v.relatoriosPausaAte > new Date() && (
              <p className="text-warn border-line border-t px-4 py-3 text-sm">
                Importação em espera até {quando(v.relatoriosPausaAte)} por
                causa da última falha.
              </p>
            )}
          </Cartao>
        );
      })}
      {diretor && vinculos.length > 0 && (
        <Cartao como="section" className="overflow-hidden">
          <TituloDeSecao apoio="Comece por poucos dias, confira com o relatório da Saipos e só depois amplie.">
            Importar histórico
          </TituloDeSecao>
          <div className="flex flex-wrap items-start justify-between gap-6 p-4">
            {relatoriosAtivos ? (
              <ImportarHistorico
                ontem={ontem}
                sugestao={diaDeslocado(ontem, -6)}
              />
            ) : (
              <p className="text-ink-3 max-w-prose text-sm">
                Para liberar a importação, defina SAIPOS_REPORTS_ENABLED como
                true no servidor e reinicie o Tetteo.
              </p>
            )}
            <TestarConexao />
          </div>
        </Cartao>
      )}
      <Cartao como="section" className="overflow-hidden">
        <TituloDeSecao
          apoio={
            historicos.length
              ? `${pendentes} de ${historicos.length} períodos ainda não concluídos.`
              : undefined
          }
        >
          Períodos do histórico
        </TituloDeSecao>
        <Tabela
          legenda="Períodos do histórico importado"
          linhas={historicos}
          chaveDaLinha={(p) => p.id}
          colunas={[
            {
              chave: "periodo",
              titulo: "Período",
              principal: true,
              celula: (p) => `${dia(p.de)} a ${dia(p.ate)}`,
            },
            {
              chave: "tipo",
              titulo: "Dados",
              celula: (p) => TIPOS[p.tipo] ?? p.tipo,
            },
            {
              chave: "estado",
              titulo: "Situação",
              celula: (p) => (
                <div className="space-y-1">
                  <Etiqueta tom={ESTADOS[p.estado]?.tom ?? "neutro"}>
                    {ESTADOS[p.estado]?.nome ?? p.estado}
                  </Etiqueta>
                  {p.mensagem && (
                    <p className="text-ink-3 max-w-sm text-xs">{p.mensagem}</p>
                  )}
                </div>
              ),
            },
            {
              chave: "quantidade",
              titulo: "Registros",
              numerica: true,
              celula: (p) => p.quantidade ?? "—",
            },
            {
              chave: "concluido",
              titulo: "Concluído em",
              celula: (p) => (p.concluidoEm ? quando(p.concluidoEm) : "—"),
            },
            ...(diretor && relatoriosAtivos
              ? [
                  {
                    chave: "acao",
                    titulo: "Ação",
                    celula: (p: (typeof historicos)[number]) =>
                      ["CONCLUIDO", "INCOMPLETO", "ERRO"].includes(p.estado) ? (
                        <Reprocessar
                          id={p.id}
                          periodo={`${TIPOS[p.tipo]} de ${dia(p.de)} a ${dia(p.ate)}`}
                        />
                      ) : (
                        "—"
                      ),
                  },
                ]
              : []),
          ]}
          vazio={
            <p className="text-ink-3 px-4 py-6 text-sm">
              Nenhum histórico solicitado. Os últimos dias entram sozinhos pela
              rotina automática.
            </p>
          }
        />
      </Cartao>
    </div>
  );
}
