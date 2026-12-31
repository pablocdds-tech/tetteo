import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { Botao, estiloDeBotao } from "@/design-system/botao";
import { CabecalhoDePagina } from "@/design-system/cabecalho-de-pagina";
import { Campo } from "@/design-system/campo";
import { Cartao, TituloDeSecao } from "@/design-system/cartao";
import { Etiqueta } from "@/design-system/etiqueta";
import { Vazio } from "@/design-system/vazio";
import { AcaoRapida } from "@/modules/links/components/painel/acao-rapida";
import { Selecao, Texto } from "@/modules/links/components/painel/campos";
import { quando } from "@/modules/links/components/painel/quando";
import {
  ROTULO_AVISO,
  ROTULO_RESULTADO,
  ultimoPorTipo,
} from "@/modules/links/pagina/avisos";
import { ROTULO_ACAO, transicoes } from "@/modules/links/pagina/equipe";
import { relogioLocal } from "@/modules/links/pagina/horarios";
import {
  dataValida,
  ROTULO_STATUS,
  seguraMesa,
  type StatusDaReserva,
} from "@/modules/links/pagina/reservas";
import { linkWhatsapp } from "@/modules/links/pagina/url";
import { paraRegistro } from "@/modules/links/services/avisos";
import { consultarConteudo } from "@/modules/links/services/conteudo";
import {
  listarBloqueios,
  reservasDoDia,
} from "@/modules/links/services/reservas";
import {
  bloquearAcao,
  desbloquearAcao,
  lembretesAcao,
  mudarReservaAcao,
  reenviarAvisoAcao,
} from "../acoes";

const DIAS = [
  "domingo",
  "segunda",
  "terça",
  "quarta",
  "quinta",
  "sexta",
  "sábado",
];
const somar = (d: string, n: number) =>
  new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const h = (hora: string) => hora.replace(":", "h");
const pessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;
const telefoneBr = (t: string) =>
  `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;
const TOM: Record<StatusDaReserva, "aviso" | "ok" | "neutro" | "ruim"> = {
  solicitada: "aviso",
  confirmada: "ok",
  compareceu: "ok",
  cancelada: "neutro",
  nao_compareceu: "ruim",
};

export default async function Reservas({
  searchParams,
}: {
  searchParams: Promise<{ data?: string }>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver") || !pode(ctx, "links.reservas")) notFound();
  if (!ctx.unidadeAtiva)
    return (
      <p className="text-ink-3 text-sm">
        Escolha uma unidade no alto da tela para ver as reservas dela.
      </p>
    );
  const { cfg, publicada, canalAvisosId } = await consultarConteudo(ctx);
  const lojas = cfg.lojas.filter((l) => l.reservas?.ativa);
  const hoje = relogioLocal(
    new Date(),
    lojas[0]?.fusoHorario ?? "America/Fortaleza",
  ).data;
  const pedida = (await searchParams).data;
  const data = pedida && dataValida(pedida) ? pedida : hoje;
  const [{ reservas, peloAtendimento }, bloqueios] = await Promise.all([
    reservasDoDia(ctx, data),
    listarBloqueios(ctx, hoje),
  ]);
  const ativas = reservas.filter((r) => seguraMesa(r.reserva));
  const quantas = ativas.length + peloAtendimento.length;
  const total =
    ativas.reduce((s, r) => s + r.reserva.pessoas, 0) +
    peloAtendimento.reduce((s, r) => s + r.pessoas, 0);
  const nomeDaLoja = (id: string) =>
    cfg.lojas.find((l) => l.id === id)?.nome ?? id;
  const outroDia = (n: number) =>
    `/pagina-de-links/reservas?data=${somar(data, n)}`;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <CabecalhoDePagina
        titulo="Reservas"
        contexto={`${DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()]}, ${br(data)}${data === hoje ? " (hoje)" : ""} · ${quantas} ${quantas === 1 ? "ativa" : "ativas"} · ${pessoas(total)}`}
        controles={
          <form method="get" className="flex flex-wrap items-end gap-2">
            <Link href={outroDia(-1)} className={estiloDeBotao("secundario")}>
              Anterior
            </Link>
            <div className="w-40">
              <Campo rotulo="Dia" name="data" type="date" defaultValue={data} />
            </div>
            <Botao type="submit" peso="secundario">
              Ver
            </Botao>
            <Link href={outroDia(1)} className={estiloDeBotao("secundario")}>
              Próximo
            </Link>
          </form>
        }
      />

      {!publicada && (
        <p className="bg-warn-sub text-warn rounded-md px-3 py-2 text-sm">
          A página está fora do ar: nenhum cliente consegue reservar agora.
        </p>
      )}
      {publicada && lojas.length === 0 && (
        <p className="bg-warn-sub text-warn rounded-md px-3 py-2 text-sm">
          As reservas estão desligadas. Ligue em Conteúdo, dentro da loja.
        </p>
      )}
      <Cartao className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span>
          {canalAvisosId
            ? "Avisos por WhatsApp ligados. O lembrete sai sozinho na véspera."
            : "Avisos por WhatsApp desligados: falta escolher o número em Conteúdo. Avise o cliente pelo botão de cada reserva."}
        </span>
        {canalAvisosId && (
          <AcaoRapida
            acao={lembretesAcao}
            rotulo="Enviar agora os lembretes de amanhã"
          />
        )}
      </Cartao>

      <Cartao>
        {reservas.length === 0 && peloAtendimento.length === 0 ? (
          <Vazio
            titulo="Nenhuma reserva neste dia"
            explicacao="Quando um cliente reservar pela página, aparece aqui."
          />
        ) : (
          <ul className="divide-line divide-y">
            {reservas.map(({ reserva: r, avisos }) => {
              const zap = linkWhatsapp(
                r.telefone,
                `Olá, ${r.nome.split(/\s+/)[0]}! Aqui é do ${cfg.marca.nome}, sobre a sua reserva ${r.codigo} de ${br(r.data).slice(0, 5)} às ${h(r.hora)}.`,
              );
              return (
                <li key={r.id} className="flex flex-col gap-3 p-4">
                  <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                    <b className="text-lg font-semibold tabular-nums">
                      {h(r.hora)}
                    </b>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-semibold">
                        {r.nome} · {pessoas(r.pessoas)}
                      </p>
                      <p className="text-ink-3">
                        {[
                          lojas.length > 1 && nomeDaLoja(r.lojaId),
                          r.ambiente,
                          `mesa ${r.mesas.join(" + ")}`,
                          telefoneBr(r.telefone),
                          `código ${r.codigo}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {(r.motivo || r.observacoes) && (
                        <p className="mt-1 break-words whitespace-pre-line">
                          {[r.motivo, r.observacoes].filter(Boolean).join(": ")}
                        </p>
                      )}
                    </div>
                    <Etiqueta tom={TOM[r.status]}>
                      {ROTULO_STATUS[r.status]}
                    </Etiqueta>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    {transicoes(r.status).map((para) => (
                      <AcaoRapida
                        key={para}
                        acao={mudarReservaAcao}
                        campos={{ id: r.id, para }}
                        rotulo={ROTULO_ACAO[para]}
                        peso={para === "confirmada" ? "primario" : "secundario"}
                      />
                    ))}
                    {zap && r.status !== "cancelada" && (
                      <a
                        href={zap}
                        target="_blank"
                        rel="noopener"
                        className={estiloDeBotao("fantasma", "pequeno")}
                      >
                        Abrir no WhatsApp
                      </a>
                    )}
                  </div>
                  {avisos.length > 0 && (
                    <ul className="text-ink-2 flex flex-col gap-2 text-sm">
                      {ultimoPorTipo(avisos.map(paraRegistro), r.id).map(
                        (a) => (
                          <li
                            key={a.tipo}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <span>
                              {ROTULO_AVISO[a.tipo]}:{" "}
                              <b className="font-semibold">
                                {ROTULO_RESULTADO[a.resultado]}
                              </b>
                              {a.motivo ? ` (${a.motivo})` : ""},{" "}
                              {quando(a.quando)}
                            </span>
                            {canalAvisosId && a.resultado !== "aceito" && (
                              <AcaoRapida
                                acao={reenviarAvisoAcao}
                                campos={{
                                  id: r.id,
                                  tipo: a.tipo,
                                  mesmoIncerto:
                                    a.resultado === "incerto" ? "sim" : "",
                                }}
                                rotulo={
                                  a.resultado === "incerto"
                                    ? "Enviar de novo mesmo assim"
                                    : "Reenviar"
                                }
                              />
                            )}
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                  <details className="text-ink-3 text-sm">
                    <summary className="cursor-pointer">Histórico</summary>
                    <ul className="mt-1">
                      {r.historico.map((e, i) => (
                        <li key={i}>
                          {quando(e.quando)}: {e.evento}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              );
            })}
            {peloAtendimento.map((r, i) => (
              <li
                key={`atendimento-${i}`}
                className="flex flex-wrap items-center gap-4 p-4 text-sm"
              >
                <b className="text-lg font-semibold tabular-nums">
                  {h(r.hora)}
                </b>
                <span className="flex-1">
                  {pessoas(r.pessoas)}, reservadas pelo atendimento no WhatsApp
                </span>
                <Etiqueta tom="ok">Confirmada</Etiqueta>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      {lojas.length > 0 && (
        <Cartao como="section">
          <TituloDeSecao apoio="Sem início e fim, fecha o dia inteiro. Quem já reservou continua com a reserva.">
            Fechar horário para reservas
          </TituloDeSecao>
          <AcaoRapida
            acao={bloquearAcao}
            campos={lojas.length === 1 ? { lojaId: lojas[0].id } : {}}
            rotulo="Fechar horário"
            tamanho="medio"
            className="grid items-end gap-4 p-4 sm:grid-cols-4"
          >
            {lojas.length > 1 && (
              <Selecao
                nome="lojaId"
                rotulo="Loja"
                opcoes={lojas.map((l): [string, string] => [l.id, l.nome])}
              />
            )}
            <Texto nome="data" rotulo="Data" tipo="date" valor={data} />
            <Texto nome="inicio" rotulo="Início" tipo="time" />
            <Texto nome="fim" rotulo="Fim" tipo="time" />
            <Texto nome="motivo" rotulo="Motivo, só para a equipe" max={120} />
          </AcaoRapida>
          {bloqueios.length > 0 && (
            <ul className="divide-line border-line divide-y border-t">
              {bloqueios.map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm"
                >
                  <span className="flex-1">
                    <b className="font-semibold">
                      {br(b.data)},{" "}
                      {b.inicio && b.fim
                        ? `${h(b.inicio)} às ${h(b.fim)}`
                        : "dia inteiro"}
                    </b>
                    <span className="text-ink-3 block">
                      {[
                        lojas.length > 1 && nomeDaLoja(b.lojaId),
                        b.motivo,
                        `por ${b.criadoPor}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <AcaoRapida
                    acao={desbloquearAcao}
                    campos={{ id: b.id }}
                    rotulo="Reabrir"
                  />
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      )}
    </div>
  );
}
