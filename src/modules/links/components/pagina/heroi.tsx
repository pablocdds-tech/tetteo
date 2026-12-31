import type { ConfiguracaoDoSite } from "../../pagina/types";
import { ehExterna, urlSegura } from "../../pagina/url";
import { IconeSacola } from "./icones";

/** A chamada principal: no banner e na barra fixa, com o mesmo destino. */
export function Chamada({
  destino,
  texto,
  className,
  aoClicar,
}: {
  destino: string;
  texto: string;
  className?: string;
  aoClicar: () => void;
}) {
  return (
    <a
      className={className}
      href={destino}
      onClick={aoClicar}
      {...(ehExterna(destino) && { target: "_blank", rel: "noopener" })}
    >
      <IconeSacola />
      {texto}
    </a>
  );
}

export function Heroi({
  cfg,
  destino,
  aoClicar,
}: {
  cfg: ConfiguracaoDoSite;
  destino: string;
  aoClicar: () => void;
}) {
  const h = cfg.heroi;
  const foto = urlSegura(h?.foto, true);
  if (!foto && !h?.titulo) return null;
  return (
    <section className="heroi">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {foto && <img src={foto} alt="" fetchPriority="high" />}
      <div className="veu" />
      <div className="txt">
        {(h?.titulo || h?.destaque) && (
          <h1>
            {h.titulo} <em>{h.destaque}</em>
          </h1>
        )}
        {h?.frase && <p>{h.frase}</p>}
        <Chamada
          className="chamada"
          destino={destino}
          texto={cfg.textos.chamada}
          aoClicar={aoClicar}
        />
      </div>
    </section>
  );
}
