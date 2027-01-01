"use client";

import { useEffect, useSyncExternalStore } from "react";
import { quemMede } from "../../pagina/rastreamento";
import type { Rastreamento } from "../../pagina/types";
import {
  acompanharEscolha,
  desistir,
  escolher,
  lerEscolha,
  ligar,
} from "./medicao";

/**
 * A pergunta ao cliente, com "sim" e "não" do mesmo tamanho, e o caminho para
 * mudar de ideia no fim da página. Sem resposta, nada é carregado.
 */
export function Privacidade({
  contas,
  comBarra,
}: {
  contas: Rastreamento;
  comBarra: boolean;
}) {
  const escolha = useSyncExternalStore(
    acompanharEscolha,
    lerEscolha,
    () => "carregando" as const,
  );
  useEffect(() => {
    if (escolha === "sim") ligar(contas);
  }, [escolha, contas]);
  const quem = quemMede(contas);
  return (
    <>
      {(escolha === "sim" || escolha === "nao") && (
        <p className="privacidade">
          {escolha === "sim"
            ? `Sua visita é medida pelo ${quem}.`
            : `Sua visita não é medida pelo ${quem}.`}{" "}
          <button
            type="button"
            onClick={() => (escolha === "sim" ? desistir() : escolher("sim"))}
          >
            {escolha === "sim" ? "Parar de medir" : "Permitir"}
          </button>
        </p>
      )}
      {escolha === null && (
        <section
          className={comBarra ? "pergunta com-barra" : "pergunta"}
          aria-label="Privacidade"
        >
          <p>
            Podemos usar cookies do {quem} para saber o que funciona na página e
            nos anúncios?{" "}
            {/* Carrega de novo de propósito: a medição não segue para lá. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/privacidade">Saiba mais</a>
          </p>
          <div>
            <button type="button" onClick={() => escolher("nao")}>
              Não
            </button>
            <button type="button" onClick={() => escolher("sim")}>
              Pode
            </button>
          </div>
        </section>
      )}
    </>
  );
}
