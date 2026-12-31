import { FormularioDeConteudo } from "./FormularioDeConteudo";

type Props = {
  ficha: string;
  noAr: { revisao: number; em?: string; por?: string };
  rascunho: { em: string; por: string; mudancas: string[] } | null;
  /** O que acabou de acontecer nesta tela, para o aviso. */
  salvo?: string;
};

const quando = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
        timeZone: "America/Fortaleza",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "";

/**
 * Estado do conteúdo no topo das telas de edição: o que está no ar, o que está
 * no rascunho, e os botões de ver a prévia, publicar e descartar.
 */
export function BarraDoRascunho({ ficha, noAr, rascunho, salvo }: Props) {
  const aviso =
    salvo === "publicar"
      ? "Publicado. O site já mostra a versão nova."
      : salvo === "descartar"
        ? "Rascunho descartado. O site continua como estava."
        : salvo === "restaurar"
          ? "Versão carregada no rascunho. Confira a prévia e publique."
          : salvo === "imagem"
            ? "Imagens atualizadas."
            : salvo
              ? "Salvo no rascunho. Ainda não está no ar."
              : "";
  return (
    <section
      className="cartao painel-rascunho"
      aria-label="Situação do conteúdo"
    >
      <p className="apoio-texto" data-teste="estado">
        {noAr.revisao === 0
          ? "No ar: o conteúdo de partida, ainda sem edições pelo painel."
          : `No ar: revisão ${noAr.revisao}, publicada por ${noAr.por} em ${quando(noAr.em)}.`}{" "}
        <a href="/links" target="_blank" rel="noopener">
          Ver o site
        </a>
      </p>
      {aviso && (
        <p className="painel-ok" role="status">
          {aviso}
        </p>
      )}
      {rascunho ? (
        <>
          <p data-teste="rascunho">
            <b>Há um rascunho que ainda não está no ar.</b> Salvo por{" "}
            {rascunho.por} em {quando(rascunho.em)}.
          </p>
          {rascunho.mudancas.length > 0 ? (
            <ul className="painel-mudancas" aria-label="O que muda">
              {rascunho.mudancas.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className="apoio-texto">
              O rascunho está igual ao que já está no ar.
            </p>
          )}
          <div className="painel-acoes">
            <a
              className="botao secundario"
              href="/links?previa=1"
              target="_blank"
              rel="noopener"
            >
              Ver a prévia
            </a>
            <FormularioDeConteudo
              secao="publicar"
              revisao={ficha}
              rotulo="Publicar"
              className="painel-em-linha"
            >
              <span className="so-leitor">Publicar o rascunho</span>
            </FormularioDeConteudo>
            <FormularioDeConteudo
              secao="descartar"
              revisao={ficha}
              rotulo="Descartar rascunho"
              secundario
              className="painel-em-linha"
              depois="/painel/conteudo"
            >
              <span className="so-leitor">Descartar o rascunho</span>
            </FormularioDeConteudo>
          </div>
        </>
      ) : (
        <p className="apoio-texto" data-teste="rascunho">
          Sem mudanças pendentes. O que você salvar vai para um rascunho, que só
          o painel enxerga até ser publicado.
        </p>
      )}
    </section>
  );
}
