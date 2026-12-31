import type { ConfiguracaoDoSite } from "../../pagina/types";
import { urlSegura } from "../../pagina/url";
import { IconeSacola } from "./icones";

export function Heroi({
  cfg,
  aoClicar,
}: {
  cfg: ConfiguracaoDoSite;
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
        <a className="chamada" href="#lojas" onClick={aoClicar}>
          <IconeSacola />
          {cfg.textos.chamada}
        </a>
      </div>
    </section>
  );
}
