import type { PostInstagram } from "../../pagina/types";
import { urlSegura } from "../../pagina/url";

/** Até 5 posts: o primeiro largo (16:10) e os demais em duas colunas quadradas. Sem posts, a seção não existe. */
export function Instagram({
  titulo,
  posts,
  perfil,
  aoClicar,
}: {
  titulo: string;
  posts: PostInstagram[];
  perfil?: string;
  aoClicar: () => void;
}) {
  const validos = posts.filter((p) => urlSegura(p.imagem, true)).slice(0, 5);
  if (!validos.length) return null;
  return (
    <section
      className="galeria"
      aria-label="Últimas do Instagram"
      data-secao-mascote="instagram"
    >
      <h2 className="secao-titulo">{titulo}</h2>
      <div className="grade">
        {validos.map((p) => {
          const link = /^https:\/\/(www\.)?instagram\.com\//.test(p.link)
            ? p.link
            : urlSegura(perfil) || "https://instagram.com";
          return (
            <a
              key={p.link + p.imagem}
              href={link}
              target="_blank"
              rel="noopener"
              style={{ backgroundImage: `url("${urlSegura(p.imagem, true)}")` }}
              aria-label={
                p.legenda
                  ? p.legenda.split("\n")[0].slice(0, 120)
                  : "Postagem do Instagram"
              }
              onClick={aoClicar}
            />
          );
        })}
      </div>
    </section>
  );
}
