import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Cartao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { Caixa } from "@/modules/links/components/painel/campos";
import { quando } from "@/modules/links/components/painel/quando";
import {
  ROTULO_CANDIDATURA,
  STATUS_CANDIDATURA,
  type StatusDaCandidatura,
} from "@/modules/links/pagina/equipe";
import { linkWhatsapp } from "@/modules/links/pagina/url";
import { listarCandidaturas } from "@/modules/links/services/candidaturas";
import { excluirCandidaturaAcao, mudarCandidaturaAcao } from "../acoes";

const simNao = (v: boolean | null) =>
  v === null ? "não informou" : v ? "sim" : "não";

export default async function Candidaturas({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver") || !pode(ctx, "links.candidaturas")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para ver as candidaturas dela.
      </p>
    );
  const pedido = (await searchParams).status;
  const status = STATUS_CANDIDATURA.find((s) => s === pedido);
  const { lista, totais } = await listarCandidaturas(ctx, status);
  const todas = Object.values(totais).reduce((a, b) => a + b, 0);
  const abas: [string, string, boolean][] = [
    ["/pagina-de-links/candidaturas", `Todas (${todas})`, !status],
    ...STATUS_CANDIDATURA.map((s): [string, string, boolean] => [
      `/pagina-de-links/candidaturas?status=${s}`,
      `${ROTULO_CANDIDATURA[s]} (${totais[s] ?? 0})`,
      s === status,
    ]),
  ];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Candidaturas"
        contexto="Quem se inscreveu pela página de links. Abrir um currículo fica registrado."
      />
      <nav aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
        {abas.map(([href, rotulo, atual]) => (
          <Link
            key={href}
            href={href}
            aria-current={atual ? "page" : undefined}
            className={estiloDeBotao(
              atual ? "secundario" : "fantasma",
              "pequeno",
            )}
          >
            {rotulo}
          </Link>
        ))}
      </nav>
      <Cartao>
        {lista.length === 0 ? (
          <Vazio
            titulo="Nenhuma candidatura aqui"
            explicacao="As vagas são ligadas em Conteúdo, na parte Vagas."
          />
        ) : (
          <ul className="divide-line divide-y">
            {lista.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 p-4 text-sm">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{c.nome}</p>
                    <p className="text-ink-3">
                      {[
                        c.cargos.join(", "),
                        c.turnos.join(", "),
                        c.bairro,
                        quando(c.criadoEm),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Etiqueta tom={c.status === "nova" ? "aviso" : "neutro"}>
                    {ROTULO_CANDIDATURA[c.status as StatusDaCandidatura]}
                  </Etiqueta>
                </div>
                <p>
                  <a
                    href={linkWhatsapp(c.telefone)}
                    target="_blank"
                    rel="noopener"
                    className="text-accent font-semibold"
                  >
                    WhatsApp {c.telefone}
                  </a>
                  {c.email && ` · ${c.email}`} · fins de semana:{" "}
                  {simNao(c.fimDeSemana)} · transporte próprio:{" "}
                  {simNao(c.transporte)}
                </p>
                {c.experiencia && (
                  <p className="break-words whitespace-pre-line">
                    <b className="font-semibold">Experiência:</b>{" "}
                    {c.experiencia}
                  </p>
                )}
                {c.motivo && (
                  <p className="break-words whitespace-pre-line">
                    <b className="font-semibold">
                      Por que quer trabalhar aqui:
                    </b>{" "}
                    {c.motivo}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <AcaoRapida
                    acao={mudarCandidaturaAcao}
                    campos={{ id: c.id }}
                    rotulo="Salvar situação"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <select
                      name="status"
                      aria-label={`Situação de ${c.nome}`}
                      defaultValue={c.status}
                      className="bg-surface border-line-2 h-8 rounded-md border px-2 text-sm"
                    >
                      {STATUS_CANDIDATURA.map((s) => (
                        <option key={s} value={s}>
                          {ROTULO_CANDIDATURA[s]}
                        </option>
                      ))}
                    </select>
                  </AcaoRapida>
                  {c.curriculoId && (
                    <a
                      href={`/api/pagina-de-links/curriculo/${c.id}`}
                      className={estiloDeBotao("secundario", "pequeno")}
                    >
                      Baixar currículo
                    </a>
                  )}
                </div>
                <details className="text-ink-3">
                  <summary className="cursor-pointer">
                    Apagar esta candidatura
                  </summary>
                  <AcaoRapida
                    acao={excluirCandidaturaAcao}
                    campos={{ id: c.id }}
                    rotulo="Apagar de vez"
                    peso="destrutivo"
                    className="mt-2"
                  >
                    <Caixa
                      nome="confirmo"
                      rotulo={`Apagar os dados e o currículo de ${c.nome}. Não dá para desfazer.`}
                    />
                  </AcaoRapida>
                </details>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
