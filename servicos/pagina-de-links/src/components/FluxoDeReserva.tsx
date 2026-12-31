"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { mascaraTelefone } from "@/domain/candidaturas";
import { relogioLocal } from "@/domain/horarios";
import {
  ambientes,
  horariosDoDia,
  LIMITES_RESERVA,
  ROTULO_STATUS,
  type StatusDaReserva,
} from "@/domain/reservas";
import type { ConfiguracaoDoSite } from "@/domain/types";
import { linkWhatsapp } from "@/domain/url";
import { registrarEvento } from "./eventos";

type Passo =
  | "unidade"
  | "pessoas"
  | "dia"
  | "horario"
  | "dados"
  | "combinados"
  | "feito"
  | "acompanhar";
type Horario = { hora: string; disponivel: boolean; motivo?: string };
type Publica = {
  codigo: string;
  lojaId: string;
  data: string;
  hora: string;
  pessoas: number;
  ambiente?: string;
  status: StatusDaReserva;
  primeiroNome: string;
};

/** Página aberta em prévia pelo painel: mostra tudo, mas não envia nada. */
const emPrevia = () => /[?&]previa=/.test(location.search);
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const somar = (data: string, n: number) =>
  new Date(Date.parse(`${data}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

function Resumo({
  cfg,
  r,
}: {
  cfg: ConfiguracaoDoSite;
  r: {
    lojaId: string;
    data: string;
    hora: string;
    pessoas: number;
    ambiente?: string;
  };
}) {
  return (
    <dl className="resumo cartao">
      {cfg.lojas.length > 1 && (
        <div>
          <dt>Unidade</dt>
          <dd>{cfg.lojas.find((l) => l.id === r.lojaId)?.nome ?? ""}</dd>
        </div>
      )}
      <div>
        <dt>Dia</dt>
        <dd>{`${DIAS[new Date(`${r.data}T12:00:00Z`).getUTCDay()]}, ${ddmm(r.data)}`}</dd>
      </div>
      <div>
        <dt>Horário</dt>
        <dd>{r.hora.replace(":", "h")}</dd>
      </div>
      <div>
        <dt>Pessoas</dt>
        <dd>{r.pessoas}</dd>
      </div>
      {r.ambiente && (
        <div>
          <dt>Ambiente</dt>
          <dd>{r.ambiente}</dd>
        </div>
      )}
    </dl>
  );
}

export function FluxoDeReserva({
  cfg,
  agoraInicial,
}: {
  cfg: ConfiguracaoDoSite;
  agoraInicial: string;
}) {
  const lojas = useMemo(
    () => cfg.lojas.filter((l) => l.reservas?.ativa),
    [cfg.lojas],
  );
  const [passo, setPasso] = useState<Passo>(
    lojas.length > 1 ? "unidade" : "pessoas",
  );
  const [lojaId, setLojaId] = useState(lojas.length === 1 ? lojas[0].id : "");
  const [pessoas, setPessoas] = useState(2);
  const [data, setData] = useState("");
  const [ambiente, setAmbiente] = useState("");
  const [hora, setHora] = useState("");
  const [horarios, setHorarios] = useState<Horario[] | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [motivo, setMotivo] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [aceite, setAceite] = useState(false);
  const [erro, setErro] = useState<{ campo?: string; mensagem: string } | null>(
    null,
  );
  const [enviando, setEnviando] = useState(false);
  const [reserva, setReserva] = useState<Publica | null>(null);
  const [podeCancelar, setPodeCancelar] = useState(false);
  const [confirmaCancelar, setConfirmaCancelar] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [finalTelefone, setFinalTelefone] = useState("");

  const loja = lojas.find((l) => l.id === lojaId);
  const regras = loja?.reservas;
  // Em teste, o mesmo instante simulado vale no navegador e no servidor.
  const relogio = useMemo(() => {
    const p =
      typeof window === "undefined"
        ? null
        : new URLSearchParams(location.search).get("agora");
    return p ?? "";
  }, []);
  const hoje = relogioLocal(
    new Date(agoraInicial),
    loja?.fusoHorario ?? lojas[0]?.fusoHorario ?? "America/Fortaleza",
  ).data;

  const dias = useMemo(() => {
    if (!loja || !regras) return [];
    const n = Math.min(regras.antecedenciaMaxDias, 20);
    return Array.from({ length: n + 1 }, (_, i) => somar(hoje, i)).map((d) => ({
      d,
      aberto: horariosDoDia(loja, regras, d, cfg.diasFechados).length > 0,
    }));
  }, [loja, regras, hoje, cfg.diasFechados]);
  const listaAmbientes = useMemo(() => ambientes(regras), [regras]);

  // Horários do dia escolhido, a cada mudança de loja, dia, grupo ou ambiente.
  useEffect(() => {
    if (passo !== "horario" || !lojaId || !data) return;
    let vivo = true;
    const q = new URLSearchParams({
      loja: lojaId,
      data,
      pessoas: String(pessoas),
    });
    if (ambiente) q.set("ambiente", ambiente);
    if (relogio) q.set("agora", relogio);
    if (emPrevia()) q.set("previa", "1");
    fetch(`/api/reservas/disponibilidade?${q}`)
      .then((r) => r.json())
      .then((j) => vivo && setHorarios(j.horarios ?? []))
      .catch(() => vivo && setHorarios([]));
    return () => {
      vivo = false;
    };
  }, [passo, lojaId, data, pessoas, ambiente, relogio]);

  const ir = (p: Passo) => {
    setErro(null);
    setPasso(p);
    requestAnimationFrame(() =>
      document.getElementById("passo-titulo")?.focus(),
    );
  };
  const escolherDia = (d: string) => {
    setData(d);
    setHora("");
    setHorarios(null);
    ir("horario");
  };
  const trocarAmbiente = (a: string) => {
    setAmbiente(a);
    setHora("");
    setHorarios(null);
  };

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (emPrevia())
      return setErro({
        mensagem: "Esta é uma prévia: nenhuma reserva é feita.",
      });
    if (!aceite)
      return setErro({
        campo: "aceite",
        mensagem: "É preciso aceitar os combinados.",
      });
    setErro(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/reservas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lojaId,
          data,
          hora,
          pessoas,
          ambiente,
          nome,
          telefone,
          motivo,
          observacoes,
          aceite,
          agora: relogio || undefined,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErro({
          campo: j.campo,
          mensagem:
            j.mensagem || "Não foi agora. Confira a internet e tente de novo.",
        });
        if (j.campo === "hora") {
          setHora("");
          setHorarios(null);
          setPasso("horario");
        } else if (["nome", "telefone", "observacoes"].includes(j.campo))
          setPasso("dados");
        return;
      }
      setReserva(j.reserva);
      setPodeCancelar(true);
      registrarEvento("reservation_complete", {
        loja: loja?.nome,
        secao: "reservas",
      });
      ir("feito");
    } catch {
      setErro({
        mensagem: "Não foi agora. Confira a internet e tente de novo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  const consultar = async (ev: FormEvent, cancelar = false) => {
    ev.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const c = reserva && cancelar ? reserva.codigo : codigo;
      const r = await fetch(
        cancelar ? "/api/reservas/cancelar" : "/api/reservas/consulta",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            codigo: c,
            finalTelefone:
              finalTelefone || telefone.replace(/\D/g, "").slice(-4),
            agora: relogio || undefined,
          }),
        },
      );
      const j = await r.json().catch(() => ({}));
      if (!r.ok)
        return setErro({
          mensagem: j.mensagem || "Não foi agora. Tente de novo.",
        });
      setReserva(j.reserva);
      setPodeCancelar(!!j.podeCancelar);
      setConfirmaCancelar(false);
      setPasso("feito");
    } catch {
      setErro({
        mensagem: "Não foi agora. Confira a internet e tente de novo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  if (!lojas.length) {
    return (
      <section className="fluxo">
        <h1>Reservas</h1>
        <p className="apoio-texto">
          No momento não estamos recebendo reservas pelo site.
        </p>
        <a className="botao secundario" href="/links">
          Voltar
        </a>
      </section>
    );
  }

  const titulo = (t: string) => (
    <h1 id="passo-titulo" tabIndex={-1}>
      {t}
    </h1>
  );
  const acima = regras && pessoas > regras.grupoMaximo;
  const zap = linkWhatsapp(
    loja?.canais.whatsapp?.numero,
    `Olá! Queremos reservar para ${pessoas} pessoas.`,
  );

  return (
    <section className="fluxo" data-passo={passo}>
      {passo === "unidade" && (
        <>
          {titulo(cfg.reservas?.titulo ?? "Reserve sua mesa")}
          <h2>Em qual unidade?</h2>
          <div className="opcoes largas">
            {lojas.map((l) => (
              <button
                key={l.id}
                type="button"
                className="opcao"
                aria-pressed={lojaId === l.id}
                onClick={() => {
                  setLojaId(l.id);
                  setData("");
                  setHora("");
                  setAmbiente("");
                  ir("pessoas");
                }}
              >
                {l.nome}
                {l.regiao && <small>{l.regiao}</small>}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="botao texto"
            onClick={() => ir("acompanhar")}
          >
            Acompanhar minha reserva
          </button>
        </>
      )}

      {passo === "pessoas" && regras && (
        <>
          {titulo(
            lojas.length > 1
              ? "Quantas pessoas?"
              : (cfg.reservas?.titulo ?? "Reserve sua mesa"),
          )}
          {lojas.length === 1 && <h2>Quantas pessoas vêm?</h2>}
          <div className="cartao">
            <div className="contador">
              <button
                type="button"
                aria-label="Uma pessoa a menos"
                disabled={pessoas <= 1}
                onClick={() => setPessoas(pessoas - 1)}
              >
                −
              </button>
              <output aria-live="polite" aria-label="Pessoas no grupo">
                {pessoas}
              </output>
              <button
                type="button"
                aria-label="Uma pessoa a mais"
                disabled={pessoas > regras.grupoMaximo}
                onClick={() => setPessoas(pessoas + 1)}
              >
                +
              </button>
            </div>
            {acima && (
              <p className="apoio-texto" role="status">
                Para grupos acima de {regras.grupoMaximo} pessoas, cuidamos de
                tudo pessoalmente.{zap ? "" : " Fale com a loja."}
              </p>
            )}
          </div>
          <div className="botoes">
            {acima ? (
              zap && (
                <a className="botao" href={zap} target="_blank" rel="noopener">
                  Combinar pelo WhatsApp
                </a>
              )
            ) : (
              <button type="button" className="botao" onClick={() => ir("dia")}>
                Continuar
              </button>
            )}
            {lojas.length > 1 && (
              <button
                type="button"
                className="botao secundario"
                onClick={() => ir("unidade")}
              >
                Voltar
              </button>
            )}
            {lojas.length === 1 && (
              <button
                type="button"
                className="botao texto"
                onClick={() => ir("acompanhar")}
              >
                Acompanhar minha reserva
              </button>
            )}
          </div>
        </>
      )}

      {passo === "dia" && (
        <>
          {titulo("Qual dia?")}
          <div className="opcoes">
            {dias.map(({ d, aberto }) => (
              <button
                key={d}
                type="button"
                className="opcao"
                disabled={!aberto}
                aria-pressed={data === d}
                aria-label={`${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${ddmm(d)}${aberto ? "" : " (sem reservas)"}`}
                onClick={() => escolherDia(d)}
              >
                {d === hoje
                  ? "hoje"
                  : DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]}
                <small>{ddmm(d)}</small>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="botao secundario"
            onClick={() => ir("pessoas")}
          >
            Voltar
          </button>
        </>
      )}

      {passo === "horario" && (
        <>
          {titulo("Que horas vocês chegam?")}
          {listaAmbientes.length > 1 && (
            <div className="campo">
              <label id="rot-ambiente">Onde preferem ficar</label>
              <div
                className="opcoes"
                role="group"
                aria-labelledby="rot-ambiente"
              >
                <button
                  type="button"
                  className="opcao"
                  aria-pressed={!ambiente}
                  onClick={() => trocarAmbiente("")}
                >
                  Tanto faz
                </button>
                {listaAmbientes.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="opcao"
                    aria-pressed={ambiente === a}
                    onClick={() => trocarAmbiente(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>
          )}
          {horarios === null ? (
            <p className="carregando" role="status">
              Buscando horários…
            </p>
          ) : horarios.some((h) => h.disponivel) ? (
            <div className="opcoes" role="group" aria-label="Horários">
              {horarios
                .filter(
                  (h) => h.motivo !== "passou" && h.motivo !== "antecedencia",
                )
                .map((h) => (
                  <button
                    key={h.hora}
                    type="button"
                    className="opcao"
                    disabled={!h.disponivel}
                    aria-pressed={hora === h.hora}
                    aria-label={
                      h.disponivel
                        ? h.hora.replace(":", "h")
                        : `${h.hora.replace(":", "h")} ${h.motivo === "bloqueado" ? "indisponível" : "lotado"}`
                    }
                    onClick={() => setHora(h.hora)}
                  >
                    {h.hora.replace(":", "h")}
                  </button>
                ))}
            </div>
          ) : (
            <p className="apoio-texto" role="status">
              Não há horário livre nesse dia para {pessoas}{" "}
              {pessoas === 1 ? "pessoa" : "pessoas"}. Escolha outro dia
              {ambiente ? " ou outro ambiente" : ""}.
            </p>
          )}
          <p className="aviso-erro" role="alert">
            {erro?.campo === "hora" ? erro.mensagem : ""}
          </p>
          <div className="botoes">
            <button
              type="button"
              className="botao"
              disabled={!hora}
              onClick={() => ir("dados")}
            >
              Continuar
            </button>
            <button
              type="button"
              className="botao secundario"
              onClick={() => ir("dia")}
            >
              Voltar
            </button>
          </div>
        </>
      )}

      {passo === "dados" && (
        <form
          className="fluxo"
          style={{ padding: 0 }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (nome.trim().length < 3)
              return setErro({
                campo: "nome",
                mensagem: "Escreva o seu nome completo.",
              });
            const t = telefone.replace(/\D/g, "");
            if (t.length < 10)
              return setErro({
                campo: "telefone",
                mensagem: "Confira o WhatsApp, com DDD.",
              });
            ir("combinados");
          }}
        >
          {titulo("Quem vamos receber?")}
          <div className="campo" data-erro={erro?.campo === "nome"}>
            <label htmlFor="res-nome">Nome completo</label>
            <input
              id="res-nome"
              value={nome}
              maxLength={LIMITES_RESERVA.nome}
              autoComplete="name"
              onChange={(e) => setNome(e.target.value)}
            />
          </div>
          <div className="campo" data-erro={erro?.campo === "telefone"}>
            <label htmlFor="res-telefone">WhatsApp</label>
            <input
              id="res-telefone"
              value={telefone}
              inputMode="tel"
              autoComplete="tel"
              maxLength={15}
              placeholder="(84) 99999-9999"
              onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
            />
            <small>Usamos só para falar sobre esta reserva.</small>
          </div>
          {!!cfg.reservas?.motivos.length && (
            <div className="campo">
              <label htmlFor="res-motivo">Qual a ocasião? (opcional)</label>
              <select
                id="res-motivo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              >
                <option value="">Prefiro não dizer</option>
                {cfg.reservas.motivos.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          )}
          <div className="campo">
            <label htmlFor="res-obs">
              Quer contar mais alguma coisa? (opcional)
            </label>
            <textarea
              id="res-obs"
              value={observacoes}
              maxLength={LIMITES_RESERVA.observacoes}
              placeholder="Ex.: é uma surpresa, vamos levar o bolo"
              onChange={(e) => setObservacoes(e.target.value)}
            />
          </div>
          <p className="aviso-erro" role="alert">
            {erro && erro.campo !== "hora" ? erro.mensagem : ""}
          </p>
          <div className="botoes">
            <button type="submit" className="botao">
              Continuar
            </button>
            <button
              type="button"
              className="botao secundario"
              onClick={() => ir("horario")}
            >
              Voltar
            </button>
          </div>
        </form>
      )}

      {passo === "combinados" && regras && (
        <form
          className="fluxo"
          style={{ padding: 0 }}
          noValidate
          onSubmit={enviar}
        >
          {titulo("Confira a sua reserva")}
          <Resumo
            cfg={cfg}
            r={{ lojaId, data, hora, pessoas, ambiente: ambiente || undefined }}
          />
          <h2>Nossos combinados</h2>
          <ul className="combinados">
            <li>
              Seguramos a mesa por {regras.toleranciaMin} minutos depois do
              horário.
            </li>
            <li>
              A mesa fica com vocês por até{" "}
              {regras.duracaoMin >= 60
                ? `${Math.floor(regras.duracaoMin / 60)}h${regras.duracaoMin % 60 ? String(regras.duracaoMin % 60).padStart(2, "0") : ""}`
                : `${regras.duracaoMin} minutos`}
              .
            </li>
            {(cfg.reservas?.combinados ?? []).map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <label className="marcar">
            <input
              type="checkbox"
              checked={aceite}
              onChange={(e) => setAceite(e.target.checked)}
            />
            Li e concordo com os combinados acima.
          </label>
          <div className="pote" aria-hidden="true">
            <label htmlFor="res-site">Não preencha</label>
            <input id="res-site" tabIndex={-1} autoComplete="off" />
          </div>
          <p className="aviso-erro" role="alert">
            {erro?.mensagem}
          </p>
          <div className="botoes">
            <button type="submit" className="botao" disabled={enviando}>
              {enviando ? "Reservando..." : "Reservar"}
            </button>
            <button
              type="button"
              className="botao secundario"
              onClick={() => ir("dados")}
            >
              Voltar
            </button>
          </div>
        </form>
      )}

      {passo === "feito" && reserva && (
        <>
          {titulo(
            reserva.status === "cancelada"
              ? "Reserva cancelada"
              : `Recebemos, ${reserva.primeiroNome}!`,
          )}
          <p className="apoio-texto">
            {reserva.status === "cancelada"
              ? "A mesa foi liberada. Quando quiser, é só reservar de novo."
              : "Guarde este código. Com ele e os 4 últimos números do seu WhatsApp você acompanha ou cancela a reserva."}
          </p>
          <p className="codigo" data-teste="codigo">
            {reserva.codigo}
          </p>
          <Resumo cfg={cfg} r={reserva} />
          <p className="apoio-texto" data-teste="status">
            Situação: <b>{ROTULO_STATUS[reserva.status]}</b>
          </p>
          <p className="aviso-erro" role="alert">
            {erro?.mensagem}
          </p>
          <div className="botoes">
            {reserva.status !== "cancelada" &&
              linkWhatsapp(
                cfg.lojas.find((l) => l.id === reserva.lojaId)?.canais.whatsapp
                  ?.numero,
              ) && (
                <a
                  className="botao"
                  target="_blank"
                  rel="noopener"
                  href={linkWhatsapp(
                    cfg.lojas.find((l) => l.id === reserva.lojaId)?.canais
                      .whatsapp?.numero,
                    `Olá! Fiz a reserva ${reserva.codigo} para ${ddmm(reserva.data)} às ${reserva.hora.replace(":", "h")}, ${reserva.pessoas} ${reserva.pessoas === 1 ? "pessoa" : "pessoas"}. Podem confirmar?`,
                  )}
                >
                  Confirmar pelo WhatsApp
                </a>
              )}
            {podeCancelar && !confirmaCancelar && (
              <button
                type="button"
                className="botao secundario"
                onClick={() => setConfirmaCancelar(true)}
              >
                Cancelar reserva
              </button>
            )}
            {podeCancelar && confirmaCancelar && (
              <>
                <button
                  type="button"
                  className="botao secundario"
                  disabled={enviando}
                  onClick={(e) => consultar(e, true)}
                >
                  Sim, cancelar
                </button>
                <button
                  type="button"
                  className="botao texto"
                  onClick={() => setConfirmaCancelar(false)}
                >
                  Manter a reserva
                </button>
              </>
            )}
            <a className="botao texto" href="/links">
              Voltar para o início
            </a>
          </div>
        </>
      )}

      {passo === "acompanhar" && (
        <form
          className="fluxo"
          style={{ padding: 0 }}
          noValidate
          onSubmit={async (e) => {
            await consultar(e);
          }}
        >
          {titulo("Acompanhar reserva")}
          <div className="campo">
            <label htmlFor="res-codigo">Código da reserva</label>
            <input
              id="res-codigo"
              value={codigo}
              maxLength={8}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="Ex.: AF5AB79K"
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            />
          </div>
          <div className="campo">
            <label htmlFor="res-final">4 últimos números do WhatsApp</label>
            <input
              id="res-final"
              value={finalTelefone}
              maxLength={4}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) =>
                setFinalTelefone(e.target.value.replace(/\D/g, ""))
              }
            />
          </div>
          <p className="aviso-erro" role="alert">
            {erro?.mensagem}
          </p>
          <div className="botoes">
            <button
              type="submit"
              className="botao"
              disabled={
                enviando || codigo.length !== 8 || finalTelefone.length !== 4
              }
            >
              {enviando ? "Buscando..." : "Buscar"}
            </button>
            <button
              type="button"
              className="botao secundario"
              onClick={() => ir(lojas.length > 1 ? "unidade" : "pessoas")}
            >
              Voltar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
