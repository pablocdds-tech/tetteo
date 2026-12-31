import type { ConfiguracaoDoSite } from "../../pagina/types";
import { ehExterna, urlSegura } from "../../pagina/url";
import type { ReactNode } from "react";
import { IconeMesa, IconePessoa } from "./icones";

/** Links de apoio. Sem link cadastrado, a reserva aparece como "Em breve" e não clica. */
export function Apoio({
  cfg,
  aoClicar,
  children,
}: {
  cfg: ConfiguracaoDoSite;
  aoClicar: (qual: "trabalhe" | "reserva") => void;
  children?: ReactNode;
}) {
  const { trabalhe, reserva } = cfg.apoio;
  const linkTrabalhe = urlSegura(trabalhe?.link, true);
  const linkReserva = urlSegura(reserva?.link, true);
  const alvo = (u: string) =>
    ehExterna(u) ? { target: "_blank", rel: "noopener" } : {};
  return (
    <section className="apoio" aria-label="Fale com a gente">
      {trabalhe && linkTrabalhe && (
        <a
          className="apoio-item"
          href={linkTrabalhe}
          {...alvo(linkTrabalhe)}
          onClick={() => aoClicar("trabalhe")}
        >
          <IconePessoa />
          <span>
            <b>{trabalhe.titulo}</b>
            {trabalhe.sub && <small>{trabalhe.sub}</small>}
          </span>
        </a>
      )}
      {reserva &&
        (linkReserva ? (
          <a
            className="apoio-item"
            href={linkReserva}
            {...alvo(linkReserva)}
            onClick={() => aoClicar("reserva")}
          >
            <IconeMesa />
            <span>
              <b>{reserva.titulo}</b>
              {reserva.sub && <small>{reserva.sub}</small>}
            </span>
          </a>
        ) : (
          <div className="apoio-item" aria-disabled="true">
            <IconeMesa />
            <span>
              <b>{reserva.titulo}</b>
              {reserva.sub && <small>{reserva.sub}</small>}
            </span>
            <em>Em breve</em>
          </div>
        ))}
      {children}
    </section>
  );
}
