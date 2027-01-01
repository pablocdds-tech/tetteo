import { emCustoExato } from "@/lib/exato";
import { lerNumeroBr } from "@/lib/numero";

import {
  converterParcelas,
  memoriaDaConversao,
  unidadeBase,
  type Apresentacao,
} from "./conversao";

/**
 * O CADASTRO DE UMA APRESENTAÇÃO — "quantas unidades-base cabem nisto".
 *
 * Fardo c/ 12, Bisnaga 1,5 kg, Porção 80 g: tudo é a mesma pergunta, e a
 * resposta é um FATOR. Ele é a única coisa que separa contar 4 fardos de
 * contar 48 latas, então é lido com o mesmo rigor de uma quantidade: até
 * quatro casas (as da coluna), maior que zero, e recusado — não arredondado —
 * quando passa disso.
 */

/** O maior fator que faz sentido: um palete de mil caixas de mil. */
const FATOR_MAXIMO = 1_000_000;

export type FatorLido =
  { ok: true; exato: number; decimal: string } | { ok: false; erro: string };

/**
 * Lê o fator digitado ("12", "1,5", "0,08") para décimos de milésimo.
 *
 * `decimal` é o texto que vai para o banco ("1.5"), montado a partir do
 * inteiro — nunca do número de ponto flutuante.
 */
export function lerFator(texto: string): FatorLido {
  const limpo = texto.trim();
  if (limpo === "") {
    return { ok: false, erro: "Informe quanto cabe nesta apresentação." };
  }
  const numero = lerNumeroBr(limpo);
  if (numero === undefined || numero === null) {
    return { ok: false, erro: "Use só números, com vírgula nos decimais." };
  }
  if (numero <= 0) {
    return {
      ok: false,
      erro: "A quantidade que cabe precisa ser maior que zero.",
    };
  }
  if (numero > FATOR_MAXIMO) {
    return { ok: false, erro: "Quantidade grande demais. Confira o número." };
  }
  // As casas são conferidas no TEXTO: em ponto flutuante 0,0801 pode virar
  // 0,08009999… e passar pelo teste errado.
  const decimais = /[.,](\d+)$/.exec(limpo)?.[1] ?? "";
  if (decimais.replace(/0+$/, "").length > 4) {
    return { ok: false, erro: "Use no máximo quatro casas depois da vírgula." };
  }

  const exato = emCustoExato(numero);
  if (exato <= 0) {
    return {
      ok: false,
      erro: "A quantidade que cabe precisa ser maior que zero.",
    };
  }
  const inteiro = Math.trunc(exato / 10_000);
  const fracao = String(exato % 10_000)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return {
    ok: true,
    exato,
    decimal: fracao ? `${inteiro}.${fracao}` : `${inteiro}`,
  };
}

/** Dois nomes são o mesmo? "Fardo c/ 12" e " fardo  C/ 12 " são. */
export const nomeNormalizado = (nome: string) =>
  nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");

/**
 * O exemplo que a tela mostra enquanto a pessoa cadastra:
 *
 *     "2 × Fardo c/ 12 + 5 un = 29 un"
 *     "2 × Porção 80 g + 0,4 kg = 0,56 kg"
 *
 * É a conta de verdade (`converterParcelas`), não um texto montado à parte —
 * se o fator estiver errado, o exemplo mostra o erro antes de alguém contar
 * com ele.
 */
export function exemploDeConversao(
  nome: string,
  fatorDecimal: string,
  unidade: string,
): string | null {
  const apresentacao: Apresentacao = {
    id: "exemplo",
    rotulo: nome.trim() || "esta apresentação",
    fator: fatorDecimal,
  };
  // Unidade inteira se conta em "5 soltas"; peso e volume, em "0,4".
  const soltas = unidade === "UN" ? 5_000 : 400;
  const conversao = converterParcelas(
    [
      { apresentacaoId: "exemplo", milesimos: 2_000 },
      { apresentacaoId: null, milesimos: soltas },
    ],
    [unidadeBase(unidade), apresentacao],
  );
  if (!conversao.ok) return null;
  return memoriaDaConversao(
    conversao.parcelas,
    conversao.totalMilesimos,
    unidade,
  );
}
