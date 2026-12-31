import { milharBr, notaBr } from "../../pagina/avaliacoes";
import type { ConfiguracaoDoSite } from "../../pagina/types";
import { urlSegura } from "../../pagina/url";
import { IconeEstrela, IconeInstagram } from "./icones";

export function Cabecalho({
  cfg,
  geral,
  aoClicar,
}: {
  cfg: ConfiguracaoDoSite;
  geral: { media: number; total: number } | null;
  aoClicar: () => void;
}) {
  const logo = urlSegura(cfg.marca.logo, true);
  const instagram = urlSegura(cfg.redes.instagram);
  return (
    <header className="topo">
      <div className="logo" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="" /> : <span>{cfg.marca.nome}</span>}
      </div>
      <div className="marca">
        {cfg.marca.nome}
        <small>{cfg.marca.slogan}</small>
        {geral && (
          <span
            className="geral"
            aria-label={`Nota ${notaBr(geral.media)} de 5, ${milharBr(geral.total)} avaliações no Google`}
          >
            <IconeEstrela />
            {notaBr(geral.media)}{" "}
            <small>· {milharBr(geral.total)} avaliações no Google</small>
          </span>
        )}
      </div>
      <nav className="redes" aria-label="Redes sociais">
        {instagram && (
          <a
            href={instagram}
            target="_blank"
            rel="noopener"
            aria-label="Instagram"
            onClick={aoClicar}
          >
            <IconeInstagram />
          </a>
        )}
      </nav>
    </header>
  );
}
