"use client";

import { useState } from "react";
import type { LugarNoGoogle } from "@/server/google-maps";

/** O Google pede o nome dele escrito assim, sem tradução. */
const Marca = () => (
  <span translate="no" className="google-maps">
    Google Maps
  </span>
);

/**
 * Busca só quando o cliente toca: o Google não deixa guardar nem adiantar, e
 * cada busca conta no limite. Se não vier, o link do Google resolve.
 */
export function AvaliacoesDoGoogle({
  avaliar,
  ver,
}: {
  avaliar: string;
  ver: string;
}) {
  const [estado, setEstado] = useState<
    LugarNoGoogle | "" | "buscando" | "falhou"
  >("");
  const buscar = async () => {
    setEstado("buscando");
    try {
      const r = await fetch("/api/avaliacoes");
      setEstado(r.ok ? ((await r.json()) as LugarNoGoogle) : "falhou");
    } catch {
      setEstado("falhou");
    }
  };
  const lugar = typeof estado === "object" ? estado : null;
  return (
    <section className="do-google" aria-label="Avaliações no Google Maps">
      <h2 className="secao-titulo">Quem já provou, conta</h2>
      {lugar && (
        <div className="quadro-google">
          <p className="nota-google">
            {lugar.nota !== null && <b>{lugar.nota.toLocaleString("pt-BR")}</b>}
            <span>
              de 5, em {lugar.total.toLocaleString("pt-BR")} avaliações
              <Marca />
            </span>
          </p>
          <ul>
            {lugar.avaliacoes.map((a, i) => (
              <li key={i}>
                <p className="autor-google">
                  {a.foto && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={a.foto}
                      alt=""
                      width={32}
                      height={32}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  {a.perfil ? (
                    <a href={a.perfil} target="_blank" rel="noopener">
                      {a.autor}
                    </a>
                  ) : (
                    <b>{a.autor}</b>
                  )}
                  <span>
                    nota {a.nota}
                    {a.quando && `, ${a.quando}`}
                  </span>
                </p>
                {a.texto && <p>{a.texto}</p>}
              </li>
            ))}
          </ul>
          <p className="aviso-google">
            Escolhidas e ordenadas por relevância pelo próprio Google, sem
            filtro nosso. O Google não verifica as avaliações, mas procura e
            remove conteúdo falso quando o identifica.
          </p>
        </div>
      )}
      <p role="status" className="sub">
        {estado === "buscando" && "Buscando no Google..."}
        {estado === "falhou" &&
          "Não deu para buscar agora. Veja direto no Google."}
      </p>
      <div className="acoes-google">
        {!lugar &&
          (estado === "falhou" ? (
            <a href={ver} target="_blank" rel="noopener">
              Ver no Google
            </a>
          ) : (
            <button
              type="button"
              onClick={buscar}
              disabled={estado === "buscando"}
            >
              Ver avaliações
            </button>
          ))}
        {lugar && (
          <a href={lugar.link ?? ver} target="_blank" rel="noopener">
            Ver todas
          </a>
        )}
        <a href={avaliar} target="_blank" rel="noopener">
          Avaliar a gente
        </a>
      </div>
    </section>
  );
}
