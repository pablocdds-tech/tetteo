import type { ReactNode } from "react";
import type { BotaoLivre } from "../../pagina/types";
import { ehExterna, urlSegura } from "../../pagina/url";
import {
  IconeCardapio,
  IconeConversa,
  IconeElo,
  IconeFone,
  IconeInstagram,
  IconeMapa,
  IconeSeta,
} from "./icones";

const ICONE: Record<BotaoLivre["icone"], () => ReactNode> = {
  link: IconeElo,
  cardapio: IconeCardapio,
  whatsapp: IconeConversa,
  mapa: IconeMapa,
  telefone: IconeFone,
  instagram: IconeInstagram,
};

/** Os botões criados pela equipe. Com mais de uma opção, tocar mostra a lista. */
export function BotoesLivres({
  botoes,
  aoClicar,
}: {
  botoes: BotaoLivre[];
  aoClicar: (id: string) => void;
}) {
  if (!botoes.length) return null;
  return (
    <section className="apoio botoes" aria-label="Links">
      {botoes.map((b) => {
        const Icone = ICONE[b.icone];
        const opcoes = b.opcoes.flatMap((o) => {
          const link = urlSegura(o.link, true);
          return link ? [{ ...o, link }] : [];
        });
        const texto = (
          <>
            <Icone />
            <span>
              <b>{b.titulo}</b>
              {b.sub && <small>{b.sub}</small>}
            </span>
          </>
        );
        const abrir = (link: string) => ({
          href: link,
          onClick: () => aoClicar(b.id),
          ...(ehExterna(link) && { target: "_blank", rel: "noopener" }),
        });
        if (!opcoes.length) return null;
        if (opcoes.length === 1)
          return (
            <a key={b.id} className="apoio-item" {...abrir(opcoes[0].link)}>
              {texto}
            </a>
          );
        return (
          <details key={b.id} className="botao-lista">
            <summary className="apoio-item">
              {texto}
              <IconeSeta />
            </summary>
            <ul>
              {opcoes.map((o, i) => (
                <li key={i}>
                  <a {...abrir(o.link)}>{o.nome}</a>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
