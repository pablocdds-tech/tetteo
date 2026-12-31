import {
  escreverFaixa,
  NIVEIS,
  type EntregaPublica,
  type Nivel,
} from "../../pagina/entrega";

const FRASE: Record<Nivel, string> = {
  rapida: "A entrega está rápida",
  normal: "A entrega está no tempo normal",
  demorada: "A entrega está demorando mais que o normal",
};
const PARADA: Record<Nivel, string> = {
  demorada: "Demorada",
  normal: "Normal",
  rapida: "Rápida",
};

/**
 * O caminho do forno até a casa. A bolinha é o pedido na rua: mais perto da
 * casa, entrega mais rápida. O ritmo com que ela pulsa acompanha o da entrega.
 * O desenho repete o que o texto diz, por isso fica fora do leitor de tela.
 */
export function CaminhoDaEntrega({ entrega }: { entrega: EntregaPublica }) {
  const { nivel, faixas, em } = entrega;
  if (nivel === "pausada")
    return (
      <section className="entrega pausada" aria-label="Entrega">
        <p className="entrega-frase">Estamos sem entrega agora</p>
        <p className="entrega-nota">Quando voltar, o tempo aparece aqui.</p>
      </section>
    );
  return (
    <section className="entrega" data-nivel={nivel} aria-label="Entrega">
      <p className="entrega-frase">{FRASE[nivel]}</p>
      <p className="entrega-tempo" aria-live="polite">
        {escreverFaixa(faixas[nivel])}
      </p>
      <div className="rota" aria-hidden="true">
        <svg className="rota-ponta" viewBox="0 0 28 28">
          <path d="M3 25V13a11 11 0 0 1 22 0v12z" />
          <path
            className="fogo"
            d="M14 13c4 4 5 6 5 8a5 5 0 0 1-10 0c0-2 2-3 2-5 1 1 2 1 3-3z"
          />
        </svg>
        <div className="rota-rua">
          <span className="rota-feita" />
          {NIVEIS.map((n) => (
            <span key={n} className="rota-parada" data-parada={n} />
          ))}
          <span className="rota-pedido" />
        </div>
        <svg className="rota-ponta" viewBox="0 0 28 28">
          <path d="M14 3 2 13h3v12h18V13h3z" />
          <path className="porta" d="M11 25v-7h6v7z" />
        </svg>
      </div>
      <div className="rota-nomes" aria-hidden="true">
        {NIVEIS.map((n) => (
          <span
            key={n}
            data-parada={n}
            className={n === nivel ? "atual" : undefined}
          >
            {PARADA[n]}
          </span>
        ))}
      </div>
      {em && (
        <p className="entrega-nota">
          Confirmado pela loja às{" "}
          {new Date(em)
            .toLocaleTimeString("pt-BR", {
              timeZone: "America/Fortaleza",
              hour: "2-digit",
              minute: "2-digit",
            })
            .replace(":", "h")}
        </p>
      )}
    </section>
  );
}
