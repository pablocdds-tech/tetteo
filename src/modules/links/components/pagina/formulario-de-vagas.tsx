"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  LIMITES_CANDIDATURA,
  mascaraTelefone,
} from "../../pagina/candidaturas";
import type { ConfiguracaoDoSite } from "../../pagina/types";
import { registrarToque } from "./toque";

export function FormularioDeVagas({
  cfg,
  previa = false,
}: {
  cfg: ConfiguracaoDoSite;
  previa?: boolean;
}) {
  const inicio = previa ? "/pagina-de-links/previa" : "/";
  const vagas = cfg.vagas;
  const [telefone, setTelefone] = useState("");
  const [arquivo, setArquivo] = useState("");
  const [erro, setErro] = useState<{ campo?: string; mensagem: string } | null>(
    null,
  );
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState("");
  const form = useRef<HTMLFormElement>(null);

  if (!vagas?.ativa) {
    return (
      <section className="fluxo">
        <h1>Trabalhe com a gente</h1>
        <p className="apoio-texto">
          No momento não estamos recebendo candidaturas pelo site.
        </p>
        <a className="botao secundario" href={inicio}>
          Voltar
        </a>
      </section>
    );
  }

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (previa)
      return setErro({
        mensagem: "Esta é uma prévia: nenhuma candidatura é enviada.",
      });
    const f = new FormData(form.current!);
    const falha = (campo: string, mensagem: string) => {
      setErro({ campo, mensagem });
      (
        form.current!.querySelector(
          `[data-campo="${campo}"] :is(input, textarea, select)`,
        ) as HTMLElement | null
      )?.focus();
    };
    // Conferência rápida na tela; o servidor confere tudo de novo.
    if (String(f.get("nome")).trim().length < 3)
      return falha("nome", "Escreva o seu nome completo.");
    if (telefone.replace(/\D/g, "").length < 10)
      return falha("telefone", "Confira o WhatsApp, com DDD.");
    if (!f.getAll("cargos").length)
      return falha("cargos", "Escolha pelo menos um cargo.");
    if (vagas.turnos.length && !f.getAll("turnos").length)
      return falha("turnos", "Escolha pelo menos um turno.");
    const cv = f.get("curriculo");
    if (cv instanceof File && cv.size > LIMITES_CANDIDATURA.arquivoBytes)
      return falha("curriculo", "O currículo passa de 5 MB.");
    if (f.get("consentimento") !== "sim")
      return falha(
        "consentimento",
        "Para enviar, é preciso autorizar o uso dos seus dados na seleção.",
      );
    setErro(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/candidaturas", { method: "POST", body: f });
      const j = await r.json().catch(() => ({}));
      if (!r.ok)
        return falha(
          j.campo ?? "",
          j.mensagem || "Não foi agora. Confira a internet e tente de novo.",
        );
      registrarToque("job_application_complete");
      setFeito(String(f.get("nome")).trim().split(/\s+/)[0]);
    } catch {
      setErro({
        mensagem: "Não foi agora. Confira a internet e tente de novo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  if (feito) {
    return (
      <section className="fluxo">
        <h1 tabIndex={-1}>Candidatura enviada!</h1>
        <p className="apoio-texto" role="status">
          Obrigado, {feito}. Recebemos os seus dados e entraremos em contato
          pelo WhatsApp se houver uma vaga com o seu perfil.
        </p>
        <a className="botao secundario" href={inicio}>
          Voltar para o início
        </a>
      </section>
    );
  }

  const comErro = (c: string) => erro?.campo === c;
  const simNao = (nome: string, rotulo: string) => (
    <fieldset className="campo" data-campo={nome}>
      <legend>{rotulo}</legend>
      <div className="opcoes">
        <label className="opcao">
          <input type="radio" name={nome} value="sim" />
          Sim
        </label>
        <label className="opcao">
          <input type="radio" name={nome} value="nao" />
          Não
        </label>
      </div>
    </fieldset>
  );

  return (
    <form ref={form} className="fluxo" noValidate onSubmit={enviar}>
      <h1>{vagas.titulo}</h1>
      {vagas.texto && <p className="apoio-texto">{vagas.texto}</p>}
      <div className="campo" data-campo="nome" data-erro={comErro("nome")}>
        <label htmlFor="vg-nome">Nome completo</label>
        <input
          id="vg-nome"
          name="nome"
          maxLength={LIMITES_CANDIDATURA.nome}
          autoComplete="name"
        />
      </div>
      <div
        className="campo"
        data-campo="telefone"
        data-erro={comErro("telefone")}
      >
        <label htmlFor="vg-telefone">WhatsApp</label>
        <input
          id="vg-telefone"
          name="telefone"
          value={telefone}
          inputMode="tel"
          autoComplete="tel"
          maxLength={15}
          placeholder="(84) 99999-9999"
          onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
        />
      </div>
      <div className="campo" data-campo="email" data-erro={comErro("email")}>
        <label htmlFor="vg-email">E-mail (opcional)</label>
        <input
          id="vg-email"
          name="email"
          type="email"
          maxLength={LIMITES_CANDIDATURA.email}
          autoComplete="email"
        />
      </div>
      <div className="campo" data-campo="bairro">
        <label htmlFor="vg-bairro">Em qual bairro você mora? (opcional)</label>
        <input
          id="vg-bairro"
          name="bairro"
          maxLength={LIMITES_CANDIDATURA.bairro}
          autoComplete="address-level3"
        />
      </div>
      <fieldset className="campo" data-campo="cargos">
        <legend>Quais cargos te interessam?</legend>
        <div className="opcoes">
          {vagas.cargos.map((c) => (
            <label key={c} className="opcao">
              <input type="checkbox" name="cargos" value={c} />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      {vagas.turnos.length > 0 && (
        <fieldset className="campo" data-campo="turnos">
          <legend>Em quais turnos você pode trabalhar?</legend>
          <div className="opcoes">
            {vagas.turnos.map((t) => (
              <label key={t} className="opcao">
                <input type="checkbox" name="turnos" value={t} />
                {t}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {cfg.lojas.length > 1 && (
        <div className="campo" data-campo="lojaId">
          <label htmlFor="vg-loja">Em qual unidade? (opcional)</label>
          <select id="vg-loja" name="lojaId" defaultValue="">
            <option value="">Qualquer uma</option>
            {cfg.lojas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
        </div>
      )}
      {simNao("fimDeSemana", "Tem disponibilidade nos fins de semana?")}
      {simNao("transporte", "Tem transporte próprio?")}
      <div
        className="campo"
        data-campo="experiencia"
        data-erro={comErro("experiencia")}
      >
        <label htmlFor="vg-exp">
          Conte a sua experiência mais importante para a vaga (opcional)
        </label>
        <textarea
          id="vg-exp"
          name="experiencia"
          maxLength={LIMITES_CANDIDATURA.texto}
        />
      </div>
      <div className="campo" data-campo="motivo">
        <label htmlFor="vg-motivo">
          Por que você quer trabalhar com a gente? (opcional)
        </label>
        <textarea
          id="vg-motivo"
          name="motivo"
          maxLength={LIMITES_CANDIDATURA.texto}
        />
      </div>
      <div
        className="campo"
        data-campo="curriculo"
        data-erro={comErro("curriculo")}
      >
        <label htmlFor="vg-cv">
          Currículo em PDF ou Word, até 5 MB (opcional)
        </label>
        <input
          id="vg-cv"
          name="curriculo"
          type="file"
          accept=".pdf,.doc,.docx,application/pdf"
          onChange={(e) => setArquivo(e.target.files?.[0]?.name ?? "")}
        />
        {arquivo && <small>Arquivo escolhido: {arquivo}</small>}
      </div>
      <div data-campo="consentimento">
        <label className="marcar">
          <input type="checkbox" name="consentimento" value="sim" />
          <span>{vagas.consentimento}</span>
        </label>
      </div>
      <div className="pote" aria-hidden="true">
        <label htmlFor="vg-site">Não preencha</label>
        <input id="vg-site" name="site" tabIndex={-1} autoComplete="off" />
      </div>
      <p className="aviso-erro" role="alert">
        {erro?.mensagem}
      </p>
      <div className="botoes">
        <button type="submit" className="botao" disabled={enviando}>
          {enviando ? "Enviando..." : "Enviar candidatura"}
        </button>
        <a className="botao secundario" href={inicio}>
          Voltar
        </a>
      </div>
    </form>
  );
}
