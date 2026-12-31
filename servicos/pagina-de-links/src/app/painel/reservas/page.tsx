import { classes } from "@/components/classes";
import { ROTULO_AVISO, ROTULO_RESULTADO, ultimoPorTipo } from "@/domain/avisos";
import { relogioLocal } from "@/domain/horarios";
import { ROTULO_ACAO, transicoes } from "@/domain/painel";
import { dataValida, ROTULO_STATUS } from "@/domain/reservas";
import { linkWhatsapp } from "@/domain/url";
import { agoraDoPedido } from "@/services/armazenamento";
import { lerAvisos } from "@/services/avisos";
import { carregarConfiguracao } from "@/services/configuracao";
import { listarBloqueios, reservasDoDia } from "@/services/painel";
import { exigir } from "@/services/sessao";
import { whatsappLigado } from "@/services/whatsapp";
import {
  acaoBloquear,
  acaoDesbloquear,
  acaoLembretes,
  acaoReenviarAviso,
  acaoReserva,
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
const telBr = (t: string) =>
  t.length === 11
    ? `(${t.slice(0, 2)}) ${t.slice(2, 7)}-${t.slice(7)}`
    : `(${t.slice(0, 2)}) ${t.slice(2, 6)}-${t.slice(6)}`;

export default async function Reservas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigir("reservas");
  const p = await searchParams;
  const cfg = await carregarConfiguracao();
  const lojas = cfg.lojas.filter((l) => l.reservas?.ativa);
  const hoje = relogioLocal(
    agoraDoPedido(p.agora),
    lojas[0]?.fusoHorario ?? "America/Fortaleza",
  ).data;
  const data = typeof p.data === "string" && dataValida(p.data) ? p.data : hoje;
  const lojaId =
    typeof p.loja === "string" && lojas.some((l) => l.id === p.loja)
      ? p.loja
      : "";
  const reservas = await reservasDoDia(data, lojaId || undefined);
  const bloqueios = (await listarBloqueios()).filter((b) => b.data >= hoje);
  const avisos = await lerAvisos();
  // resultado do botão de lembretes: enviados.incertos.falhas
  const partes = /^(\d+)\.(\d+)\.(\d+)$/.exec(
    typeof p.lembretes === "string" ? p.lembretes : "",
  );
  const resumoDosLembretes = !partes
    ? ""
    : Number(partes[1]) + Number(partes[2]) + Number(partes[3]) === 0
      ? "Nenhum lembrete para enviar: só recebem as reservas confirmadas de amanhã, feitas antes de hoje, que ainda não receberam."
      : `Lembretes: ${partes[1]} enviados${Number(partes[2]) ? `, ${partes[2]} sem confirmação` : ""}${Number(partes[3]) ? `, ${partes[3]} não enviados` : ""}.`;
  const hora = (iso: string) =>
    new Date(iso).toLocaleString("pt-BR", {
      timeZone: lojas[0]?.fusoHorario ?? "America/Fortaleza",
      dateStyle: "short",
      timeStyle: "short",
    });
  const nomeLoja = (id: string) =>
    cfg.lojas.find((l) => l.id === id)?.nome ?? id;
  const volta = `/painel/reservas?data=${data}${lojaId ? `&loja=${lojaId}` : ""}`;
  const link = (d: string) =>
    `/painel/reservas?data=${d}${lojaId ? `&loja=${lojaId}` : ""}`;
  const ativas = reservas.filter(
    (r) =>
      r.status === "solicitada" ||
      r.status === "confirmada" ||
      r.status === "compareceu",
  );

  return (
    <>
      <h1>Reservas</h1>
      <p className="apoio-texto" data-teste="avisos-estado">
        {whatsappLigado()
          ? "Avisos automáticos por WhatsApp: ligados."
          : "Avisos automáticos por WhatsApp: desligados (falta configurar o envio no servidor). Use o botão Avisar no WhatsApp de cada reserva."}
      </p>
      {whatsappLigado() && (
        <form action={acaoLembretes} className="painel-em-linha">
          <input type="hidden" name="volta" value={volta} />
          {typeof p.agora === "string" && (
            <input type="hidden" name="agora" value={p.agora} />
          )}
          <button type="submit" className="botao secundario">
            Enviar agora os lembretes de amanhã
          </button>
        </form>
      )}
      {resumoDosLembretes && (
        <p className="painel-ok" role="status" data-teste="lembretes">
          {resumoDosLembretes}
        </p>
      )}
      {typeof p.erro === "string" && (
        <p className="aviso-erro" role="alert">
          {p.erro}
        </p>
      )}
      <form className="painel-filtro" method="get">
        <a
          className="botao secundario"
          href={link(somar(data, -1))}
          aria-label="Dia anterior"
        >
          ‹
        </a>
        <div className="campo">
          <label htmlFor="pn-data">Dia</label>
          <input id="pn-data" name="data" type="date" defaultValue={data} />
        </div>
        {lojas.length > 1 && (
          <div className="campo">
            <label htmlFor="pn-loja">Unidade</label>
            <select id="pn-loja" name="loja" defaultValue={lojaId}>
              <option value="">Todas</option>
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className="botao secundario">
          Ver
        </button>
        <a
          className="botao secundario"
          href={link(somar(data, 1))}
          aria-label="Dia seguinte"
        >
          ›
        </a>
      </form>
      <p className="apoio-texto" data-teste="resumo-do-dia">
        {DIAS[new Date(`${data}T12:00:00Z`).getUTCDay()]}, {br(data)}
        {data === hoje ? " (hoje)" : ""} · {ativas.length}{" "}
        {ativas.length === 1 ? "reserva ativa" : "reservas ativas"} ·{" "}
        {ativas.reduce((s, r) => s + r.pessoas, 0)} pessoas
      </p>

      {reservas.length === 0 && (
        <p className="cartao">Nenhuma reserva neste dia.</p>
      )}
      <ul className="painel-lista">
        {reservas.map((r) => {
          const zap = linkWhatsapp(
            r.telefone,
            `Olá, ${r.nome.split(/\s+/)[0]}! Aqui é do ${cfg.marca.nome}. Sua reserva ${r.codigo} para ${br(r.data).slice(0, 5)} às ${r.hora.replace(":", "h")}, ${r.pessoas} ${r.pessoas === 1 ? "pessoa" : "pessoas"}, está confirmada.`,
          );
          return (
            <li
              key={r.id}
              className="cartao"
              data-reserva={r.codigo}
              data-status={r.status}
            >
              <div className="painel-linha">
                <b className="painel-hora">{r.hora.replace(":", "h")}</b>
                <div>
                  <b>{r.nome}</b>
                  <small>
                    {r.pessoas} {r.pessoas === 1 ? "pessoa" : "pessoas"} ·{" "}
                    {lojas.length > 1 ? `${nomeLoja(r.lojaId)} · ` : ""}
                    {r.ambiente ? `${r.ambiente} · ` : ""}mesa{" "}
                    {r.mesas.join(" + ")}
                  </small>
                </div>
                <span
                  className={classes(
                    "status",
                    r.status === "cancelada" || r.status === "nao_compareceu"
                      ? "fechado"
                      : "aberto",
                  )}
                >
                  {ROTULO_STATUS[r.status]}
                </span>
              </div>
              <dl className="resumo">
                <div>
                  <dt>Código</dt>
                  <dd>{r.codigo}</dd>
                </div>
                <div>
                  <dt>WhatsApp</dt>
                  <dd>{telBr(r.telefone)}</dd>
                </div>
                {r.motivo && (
                  <div>
                    <dt>Ocasião</dt>
                    <dd>{r.motivo}</dd>
                  </div>
                )}
                {r.observacoes && (
                  <div>
                    <dt>Observações</dt>
                    <dd>{r.observacoes}</dd>
                  </div>
                )}
              </dl>
              <div className="painel-acoes">
                {transicoes(r.status).map((para) => (
                  <form key={para} action={acaoReserva}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="para" value={para} />
                    <input type="hidden" name="volta" value={volta} />
                    <button
                      type="submit"
                      className={classes(
                        "botao",
                        para !== "confirmada" &&
                          para !== "compareceu" &&
                          "secundario",
                      )}
                    >
                      {ROTULO_ACAO[para]}
                    </button>
                  </form>
                ))}
                {zap && r.status !== "cancelada" && (
                  <a
                    className="botao secundario"
                    href={zap}
                    target="_blank"
                    rel="noopener"
                  >
                    Avisar no WhatsApp
                  </a>
                )}
              </div>
              {ultimoPorTipo(avisos, r.id).length > 0 && (
                <ul className="painel-avisos" aria-label="Avisos por WhatsApp">
                  {ultimoPorTipo(avisos, r.id).map((a) => (
                    <li
                      key={a.tipo}
                      data-aviso={a.tipo}
                      data-resultado={a.resultado}
                    >
                      <span>
                        {ROTULO_AVISO[a.tipo]}:{" "}
                        <b>{ROTULO_RESULTADO[a.resultado]}</b>
                        {a.motivo ? ` (${a.motivo})` : ""} · {hora(a.quando)}
                      </span>
                      {(a.resultado === "nao-chegou" ||
                        a.resultado === "incerto") && (
                        <form action={acaoReenviarAviso}>
                          <input type="hidden" name="id" value={r.id} />
                          <input type="hidden" name="tipo" value={a.tipo} />
                          <input type="hidden" name="volta" value={volta} />
                          {a.resultado === "incerto" && (
                            <input
                              type="hidden"
                              name="mesmoIncerto"
                              value="sim"
                            />
                          )}
                          <button type="submit" className="botao secundario">
                            {a.resultado === "incerto"
                              ? "Enviar de novo mesmo assim"
                              : "Reenviar"}
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <details>
                <summary>Histórico</summary>
                <ul className="painel-historico">
                  {r.historico.map((h, i) => (
                    <li key={i}>
                      {new Date(h.quando).toLocaleString("pt-BR", {
                        timeZone: lojas[0]?.fusoHorario ?? "America/Fortaleza",
                        dateStyle: "short",
                        timeStyle: "short",
                      })}{" "}
                      · {h.evento}
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>

      <h2>Bloquear horário</h2>
      <p className="apoio-texto">
        Sem início e fim, bloqueia o dia inteiro. Quem já reservou continua com
        a reserva.
      </p>
      <form className="cartao painel-bloqueio" action={acaoBloquear}>
        <input type="hidden" name="volta" value={volta} />
        {lojas.length > 1 ? (
          <div className="campo">
            <label htmlFor="bl-loja">Unidade</label>
            <select
              id="bl-loja"
              name="lojaId"
              defaultValue={lojaId || lojas[0]?.id}
            >
              {lojas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nome}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <input type="hidden" name="lojaId" value={lojas[0]?.id ?? ""} />
        )}
        <div className="campo">
          <label htmlFor="bl-data">Data</label>
          <input
            id="bl-data"
            name="data"
            type="date"
            defaultValue={data}
            min={hoje}
            required
          />
        </div>
        <div className="campo">
          <label htmlFor="bl-inicio">Início</label>
          <input id="bl-inicio" name="inicio" type="time" />
        </div>
        <div className="campo">
          <label htmlFor="bl-fim">Fim</label>
          <input id="bl-fim" name="fim" type="time" />
        </div>
        <div className="campo">
          <label htmlFor="bl-motivo">Motivo (só para a equipe)</label>
          <input id="bl-motivo" name="motivo" maxLength={120} />
        </div>
        <button type="submit" className="botao">
          Bloquear
        </button>
      </form>
      <ul className="painel-lista">
        {bloqueios.map((b) => (
          <li key={b.id} className="cartao painel-linha" data-bloqueio={b.id}>
            <div>
              <b>
                {br(b.data)} ·{" "}
                {b.inicio
                  ? `${b.inicio.replace(":", "h")} às ${b.fim!.replace(":", "h")}`
                  : "dia inteiro"}
              </b>
              <small>
                {nomeLoja(b.lojaId)}
                {b.motivo ? ` · ${b.motivo}` : ""} · por {b.criadoPor}
              </small>
            </div>
            <form action={acaoDesbloquear}>
              <input type="hidden" name="id" value={b.id} />
              <input type="hidden" name="volta" value={volta} />
              <button type="submit" className="botao secundario">
                Liberar
              </button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
