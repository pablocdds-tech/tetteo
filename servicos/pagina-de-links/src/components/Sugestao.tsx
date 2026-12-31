"use client";

import { useRef, useState, type FormEvent } from "react";
import { LIMITES, validarSugestao } from "@/domain/sugestao";
import { IconeIdeia, IconeSeta } from "./icones";
import { classes } from "./classes";

export function Sugestao({
  titulo,
  sub,
  aoEnviar,
}: {
  titulo: string;
  sub?: string;
  aoEnviar: () => void;
}) {
  const [aberta, setAberta] = useState(false);
  const [erro, setErro] = useState<{
    campo?: "nome" | "texto" | "ambos";
    mensagem: string;
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState("");
  const caixa = useRef<HTMLDivElement>(null);
  const nome = useRef<HTMLInputElement>(null);
  const texto = useRef<HTMLTextAreaElement>(null);
  const isca = useRef<HTMLInputElement>(null);

  const alternar = () => {
    const abrir = !aberta;
    setAberta(abrir);
    if (abrir && !feito)
      requestAnimationFrame(() =>
        caixa.current?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
  };

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    const s = { nome: nome.current!.value, texto: texto.current!.value };
    const e = validarSugestao(s);
    if (e) {
      const ambos = e.mensagem.includes(" e a ");
      setErro({ campo: ambos ? "ambos" : e.campo, mensagem: e.mensagem });
      (e.campo === "nome" ? nome : texto).current!.focus();
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      // Modo de prévia (?previa=): mostra o fluxo inteiro sem gravar nada.
      if (!/[?&]previa=/.test(location.search)) {
        const r = await fetch("/api/sugestoes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...s, site: isca.current!.value }),
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(
            r.status === 422 || r.status === 429 ? j.mensagem : "",
          );
        }
      }
      aoEnviar();
      setFeito(s.nome.trim().split(/\s+/)[0]);
    } catch (e) {
      setErro({
        mensagem:
          (e as Error).message ||
          "Não foi agora. Confira a internet e tente de novo.",
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      ref={caixa}
      className={classes("sug", aberta && "aberta")}
      id="sugestao"
    >
      <button
        type="button"
        className="apoio-item"
        aria-expanded={aberta}
        aria-controls="sugestao-conteudo"
        onClick={alternar}
      >
        <IconeIdeia />
        <span>
          <b>{titulo}</b>
          {sub && <small>{sub}</small>}
        </span>
        <IconeSeta />
      </button>
      <div id="sugestao-conteudo" hidden={!aberta}>
        {feito ? (
          <p className="ok" role="status">
            <b>Valeu, {feito}!</b> Sua sugestão chegou pra gente.
          </p>
        ) : (
          <form noValidate onSubmit={enviar}>
            <div>
              <label htmlFor="sug-nome">Seu nome</label>
              <input
                ref={nome}
                id="sug-nome"
                name="nome"
                maxLength={LIMITES.nome}
                autoComplete="name"
                className={
                  erro?.campo === "nome" || erro?.campo === "ambos"
                    ? "erro"
                    : undefined
                }
              />
            </div>
            <div>
              <label htmlFor="sug-texto">Sua sugestão</label>
              <textarea
                ref={texto}
                id="sug-texto"
                name="texto"
                maxLength={LIMITES.texto}
                placeholder="Pode ser um sabor, um horário, uma ideia..."
                className={
                  erro?.campo === "texto" || erro?.campo === "ambos"
                    ? "erro"
                    : undefined
                }
              />
            </div>
            <div className="pote" aria-hidden="true">
              <label htmlFor="sug-site">Não preencha</label>
              <input
                ref={isca}
                id="sug-site"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>
            <p className="aviso" role="alert">
              {erro?.mensagem}
            </p>
            <button type="submit" disabled={enviando}>
              {enviando ? "Enviando..." : "Enviar sugestão"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
