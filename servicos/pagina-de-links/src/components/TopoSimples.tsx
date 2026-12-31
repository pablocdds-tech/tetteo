import type { ConfiguracaoDoSite } from "@/domain/types";
import { urlSegura } from "@/domain/url";
import { IconeEsquerda } from "./icones";

/** Cabeçalho das páginas internas: marca e volta para a página de links. */
export function TopoSimples({ cfg }: { cfg: ConfiguracaoDoSite }) {
  const logo = urlSegura(cfg.marca.logo, true);
  return (
    <>
      {cfg.demonstracao && (
        <p className="demo">
          Conteúdo de demonstração. Não representa dados reais.
        </p>
      )}
      <header className="topo">
        <a
          className="voltar"
          href="/links"
          aria-label="Voltar para a página inicial"
        >
          <IconeEsquerda />
        </a>
        <div className="logo pequeno" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img src={logo} alt="" /> : <span>{cfg.marca.nome}</span>}
        </div>
        <div className="marca">
          {cfg.marca.nome}
          <small>{cfg.marca.slogan}</small>
        </div>
      </header>
    </>
  );
}
