/**
 * ARITMÉTICA EXATA — dinheiro e quantidade sem ponto flutuante.
 *
 * Quilos vezes custo por quilo, somados por dezenas de linhas e divididos por
 * um total: em ponto flutuante essa conta erra — pouco em cada linha, e o
 * bastante no total para o número da tela não bater com o de quem confere na
 * calculadora.
 *
 *     0.1 + 0.2                 → 0.30000000000000004
 *     1.005 * 100               → 100.49999999999999   (arredonda para 1,00)
 *
 * Então aqui NADA é fração. Tudo vira inteiro numa escala fixa, a conta é
 * feita em inteiros, e só a tela volta a mostrar vírgula:
 *
 *     dinheiro      centavos              R$ 34,00     →      3400
 *     quantidade    milésimos             48 kg        →     48000
 *     custo         décimos de milésimo   R$ 34,0000   →    340000
 *     percentual    pontos-base           38%          →      3800
 *
 * São as mesmas casas das colunas do banco (`Decimal(14,2)`, `(14,3)` e
 * `(14,4)`), então ler e gravar não arredonda nada.
 *
 * A multiplicação e a divisão passam por `BigInt`: quantidade vezes custo
 * estoura os 53 bits de um número comum bem antes de estourar o estoque de
 * uma pizzaria. Somas e subtrações de centavos cabem com folga num número —
 * e é por isso que os resultados saem como `number` inteiro, que atravessa
 * JSON sem cerimônia.
 */

/** O que o Prisma devolve (`Decimal`), ou um número, ou um texto. */
export type Decimalizavel = string | number | bigint | { toString(): string };

const SO_NUMERO = /^(-?)(\d+)(?:\.(\d+))?$/;

/**
 * Lê um decimal para inteiro na escala pedida.
 *
 * Casas a mais são arredondadas com METADE PARA LONGE DO ZERO — 0,005 vira
 * 0,01 e −0,005 vira −0,01. É a regra que qualquer pessoa usa no papel, e a
 * mesma dos dois lados do zero: com "metade para cima", um estorno de 0,005
 * não anularia o lançamento que ele estorna.
 */
export function paraEscala(valor: Decimalizavel, casas: number): bigint {
  if (typeof valor === "bigint") return valor * 10n ** BigInt(casas);

  let texto: string;
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) {
      throw new Error("Valor numérico inválido.");
    }
    // Um número comum só guarda ~15 dígitos: pedir casas de sobra devolve o
    // valor como ele realmente está, sem notação científica.
    texto = valor.toFixed(Math.min(casas + 6, 20));
  } else {
    const decimal = valor as { toFixed?: (casas: number) => string };
    // O Decimal do Prisma escreve "1e-7" para números pequenos. `toFixed`
    // devolve sempre o número por extenso.
    texto =
      typeof valor !== "string" && typeof decimal.toFixed === "function"
        ? decimal.toFixed(casas + 6)
        : String(valor).trim();
  }

  const partes = SO_NUMERO.exec(texto);
  if (!partes) {
    throw new Error(`Não deu para ler "${texto}" como número.`);
  }

  const negativo = partes[1] === "-";
  const fracao = partes[3] ?? "";
  const mantida = fracao.slice(0, casas).padEnd(casas, "0");
  let inteiro = BigInt(partes[2] + mantida);

  // O primeiro dígito cortado decide: 5 ou mais sobe.
  if (fracao.length > casas && fracao.charCodeAt(casas) >= 53) inteiro += 1n;

  return negativo ? -inteiro : inteiro;
}

/** Reais → centavos. */
export const emCentavos = (valor: Decimalizavel) =>
  Number(paraEscala(valor, 2));

/** Quantidade → milésimos. */
export const emMilesimos = (valor: Decimalizavel) =>
  Number(paraEscala(valor, 3));

/** Custo unitário → décimos de milésimo de real. */
export const emCustoExato = (valor: Decimalizavel) =>
  Number(paraEscala(valor, 4));

/** Divisão inteira com metade para longe do zero. */
export function dividir(numerador: bigint, denominador: bigint): bigint {
  if (denominador === 0n) throw new Error("Divisão por zero.");
  const negativo = numerador < 0n !== denominador < 0n;
  const n = numerador < 0n ? -numerador : numerador;
  const d = denominador < 0n ? -denominador : denominador;
  const quociente = (n * 2n + d) / (d * 2n);
  return negativo ? -quociente : quociente;
}

/**
 * Quanto vale uma quantidade, em centavos.
 *
 * milésimos × décimos de milésimo dá 10⁷ por real; dividir por 10⁵ deixa em
 * centavos. O arredondamento acontece aqui, UMA vez por linha — e o total é a
 * soma das linhas já arredondadas, para quem soma a coluna na calculadora
 * chegar no mesmo número que a tela mostra.
 */
export function valorDaQuantidade(milesimos: number, custoExato: number) {
  return Number(dividir(BigInt(milesimos) * BigInt(custoExato), 100_000n));
}

/** Custo unitário exato a partir de um valor e de uma quantidade. */
export function custoUnitarioDe(centavos: number, milesimos: number) {
  if (milesimos === 0) return null;
  return Number(dividir(BigInt(centavos) * 100_000n, BigInt(milesimos)));
}

/**
 * Quanto uma parte é do todo, em pontos-base (10 000 = 100%).
 *
 * `null` quando não há todo. Devolver zero ali faria "sem receita" virar
 * "CMV de 0%" — e ausência de informação não é um CMV ótimo.
 */
export function pontosBase(parte: number, todo: number): number | null {
  if (todo <= 0) return null;
  return Number(dividir(BigInt(parte) * 10_000n, BigInt(todo)));
}

/** A fatia de um valor, dada em pontos-base: 38% de R$ 75.000. */
export function fatia(centavos: number, bps: number) {
  return Number(dividir(BigInt(centavos) * BigInt(bps), 10_000n));
}

/** Milésimos × fator (4 casas) → milésimos. "3 bisnagas de 1,5 kg" = 4,5 kg. */
export function multiplicarPorFator(milesimos: number, fatorExato: number) {
  return Number(dividir(BigInt(milesimos) * BigInt(fatorExato), 10_000n));
}

/** Soma de inteiros, recusando o que não é inteiro — a rede de proteção. */
export function somar(valores: Iterable<number>) {
  let total = 0;
  for (const v of valores) {
    if (!Number.isInteger(v)) {
      throw new Error("A aritmética exata só soma valores inteiros.");
    }
    total += v;
  }
  return total;
}

/** Centavos → reais, para `formatarMoeda`. Só na borda, nunca no meio da conta. */
export const emReais = (centavos: number) => centavos / 100;

/** Milésimos → quantidade, para `formatarQuantidade`. */
export const emQuantidade = (milesimos: number) => milesimos / 1000;

/** Pontos-base → percentual com uma casa: 4020 → "40,2". */
export function percentualDe(bps: number, casas = 1) {
  return (bps / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

/** Diferença entre dois percentuais, em pontos percentuais: 220 → "+2,2". */
export function pontosPercentuais(bps: number, casas = 1) {
  const texto = percentualDe(Math.abs(bps), casas);
  if (bps === 0) return texto;
  return `${bps > 0 ? "+" : "−"}${texto}`;
}
