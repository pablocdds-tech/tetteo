import type { destaquesDeHoje } from "../../pagina/vitrine";
import { escreverPreco } from "../../pagina/vitrine";
import { ehExterna, urlSegura } from "../../pagina/url";

/** Os destaques de hoje, em uma fileira que desliza com o dedo. */
export function Vitrine({
  titulo,
  itens,
  aoClicar,
}: {
  titulo: string;
  itens: ReturnType<typeof destaquesDeHoje>;
  aoClicar: (id: string) => void;
}) {
  if (!itens.length) return null;
  return (
    <section className="vitrine" aria-label={titulo}>
      <h2 className="secao-titulo">{titulo}</h2>
      <ul className={itens.length === 1 ? "fileira sozinho" : "fileira"}>
        {itens.map((d) => {
          const miolo = (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlSegura(d.foto, true)} alt="" loading="lazy" />
              <span className="prato-nome">{d.titulo}</span>
              {d.descricao && (
                <span className="prato-sobre">{d.descricao}</span>
              )}
              {d.preco && (
                <span className="prato-preco">
                  {d.precoAntes && (
                    <s>
                      <span className="so-leitor">De </span>R${" "}
                      {escreverPreco(d.precoAntes)}
                    </s>
                  )}
                  <b>
                    {d.precoAntes && <span className="so-leitor">por </span>}
                    <small>R$</small> {escreverPreco(d.preco)}
                  </b>
                </span>
              )}
            </>
          );
          return (
            <li key={d.id}>
              {d.destino ? (
                <a
                  className="prato"
                  href={d.destino}
                  {...(ehExterna(d.destino) && {
                    target: "_blank",
                    rel: "noopener",
                  })}
                  onClick={() => aoClicar(d.id)}
                >
                  {miolo}
                </a>
              ) : (
                <div className="prato">{miolo}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
