import { Cartao } from "@/design-system/cartao";
import { estiloDeBotao } from "@/design-system/botao";
import { Etiqueta } from "@/design-system/etiqueta";
import type { EstadoDoConteudo } from "../../services/conteudo";
import { Formulario } from "./formulario";
import { quando } from "./quando";

/** O que está no ar, o que mudou no rascunho, e os botões de prévia e publicar. */
export function Situacao({
  estado: { noAr, rascunho, publicada, ficha },
  endereco,
  podeEditar,
}: {
  estado: EstadoDoConteudo;
  /** Endereço público, quando configurado no servidor. */
  endereco: string | null;
  podeEditar: boolean;
}) {
  return (
    <Cartao como="section" className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Etiqueta tom={publicada ? "ok" : "neutro"}>
          {publicada ? "No ar" : "Fora do ar"}
        </Etiqueta>
        {rascunho && <Etiqueta tom="aviso">Rascunho não publicado</Etiqueta>}
        <span className="text-ink-3">
          {noAr.revisao
            ? `Última publicação: ${noAr.por}, ${quando(noAr.em)}.`
            : "Ainda não foi publicada."}
        </span>
        {publicada && endereco && (
          <a
            href={endereco}
            target="_blank"
            rel="noopener"
            className="text-accent font-semibold"
          >
            Ver a página
          </a>
        )}
      </div>
      {!endereco && (
        <p className="bg-warn-sub text-warn rounded-md px-3 py-2 text-sm">
          O endereço público ainda não foi ligado no servidor. Dá para editar e
          ver a prévia; o cliente só entra depois disso.
        </p>
      )}
      {rascunho ? (
        <div className="text-sm">
          <p>
            Salvo por {rascunho.por}, {quando(rascunho.em)}. O que muda:
          </p>
          <ul className="text-ink-2 mt-1 list-disc pl-5">
            {(rascunho.mudancas.length
              ? rascunho.mudancas
              : ["Nada: está igual ao que já foi publicado."]
            ).map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-ink-3 text-sm">
          Sem mudanças pendentes. O que você salvar fica no rascunho até ser
          publicado.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        <a
          href="/pagina-de-links/previa"
          target="_blank"
          rel="noopener"
          className={estiloDeBotao("secundario")}
        >
          Ver a prévia
        </a>
        {podeEditar && (rascunho || (noAr.revisao > 0 && !publicada)) && (
          <Formulario
            secao="publicar"
            ficha={ficha}
            rotulo="Publicar"
            peso="primario"
            emLinha
          />
        )}
        {podeEditar && rascunho && (
          <Formulario
            secao="descartar"
            ficha={ficha}
            rotulo="Descartar rascunho"
            peso="fantasma"
            emLinha
          />
        )}
        {podeEditar && publicada && (
          <Formulario
            secao="tirarDoAr"
            ficha={ficha}
            rotulo="Tirar do ar"
            peso="fantasma"
            emLinha
          />
        )}
      </div>
    </Cartao>
  );
}
