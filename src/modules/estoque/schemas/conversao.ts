import { emCustoExato, multiplicarPorFator, paraEscala } from "@/lib/exato";
import { formatarQuantidade, lerNumeroBr } from "@/lib/numero";
import { sigla } from "@/lib/unidades";

/**
 * CONTAR DO JEITO QUE A MERCADORIA ESTÁ NA PRATELEIRA.
 *
 * Ninguém encontra "29 unidades" de refrigerante. Encontra dois fardos
 * fechados e cinco latas soltas. Ninguém encontra "4,9 kg" de catupiry:
 * encontra três bisnagas fechadas e uma aberta, que vai para a balança.
 *
 * Pedir o total obriga a pessoa a fazer a conta de cabeça, dentro de uma
 * câmara fria, e é nessa conta que o estoque erra: 2 × 12 + 5 vira 27, ou o
 * fardo de 12 é contado como 6. Então a tela pergunta o que a pessoa VÊ, e a
 * conta é daqui:
 *
 *     2 × Fardo c/ 12      24 un
 *     5 un                  5 un
 *                          ─────
 *                          29 un
 *
 * A mesma função roda no celular (para mostrar o total enquanto a pessoa
 * digita) e no servidor (que refaz a conta antes de gravar — o total que
 * vale nunca é o que veio digitado do aparelho).
 *
 * Nada aqui é constante: o fardo tem 12 porque o cadastro da loja diz 12.
 * Sem fator cadastrado não há conversão — a tela não inventa uma caixa.
 */

/** Uma forma de contar um insumo. */
export type Apresentacao = {
  /** `null` é a unidade base, solta: as latas fora do fardo, os gramas. */
  id: string | null;
  /** "Fardo c/ 12", "Bisnaga 1,5 kg", "Porção 80 g". */
  rotulo: string;
  /** Quantas unidades-base cabem em uma. Texto decimal: "12", "1.5", "0.08". */
  fator: string;
};

/** O que a pessoa informou de UMA apresentação. */
export type Parcela = {
  apresentacaoId: string | null;
  /** Em milésimos: "3" bisnagas = 3000; "0,4" kg = 400. */
  milesimos: number;
};

export type ParcelaConvertida = Parcela & {
  rotulo: string;
  /** O fator em décimos de milésimo, como foi usado. */
  fatorExato: number;
  /** Quanto esta parcela vale na unidade base, em milésimos. */
  subtotalMilesimos: number;
};

export type Conversao =
  | { ok: true; totalMilesimos: number; parcelas: ParcelaConvertida[] }
  | { ok: false; erro: string };

/** A apresentação que sempre existe: a própria unidade do insumo. */
export function unidadeBase(unidade: string): Apresentacao {
  return { id: null, rotulo: sigla(unidade), fator: "1" };
}

/** Uma quantidade de até três casas cabe num inteiro de 12 dígitos com folga. */
const LIMITE_MILESIMOS = 999_999_999_999;

/**
 * Lê o que foi digitado num campo de quantidade.
 *
 *   ""         → vazio: a pessoa não informou esta parcela
 *   "12,5"     → 12 500 milésimos
 *   "1,2345"   → recusado: quatro casas não cabem, e arredondar escondido
 *                faria a tela mostrar um número e o banco guardar outro
 *   "-3"       → recusado
 */
export function lerQuantidade(
  texto: string,
): { ok: true; milesimos: number | null } | { ok: false; erro: string } {
  const limpo = texto.trim();
  if (limpo === "") return { ok: true, milesimos: null };

  const numero = lerNumeroBr(limpo);
  if (numero === undefined || numero === null) {
    return { ok: false, erro: "Use só números, com vírgula nos decimais." };
  }
  if (numero < 0) {
    return { ok: false, erro: "A quantidade não pode ser negativa." };
  }

  // Confere as casas no TEXTO, não no número: 1,2345 em ponto flutuante pode
  // virar 1,2344999… e passar pelo teste errado.
  const decimais = /[.,](\d+)$/.exec(limpo)?.[1] ?? "";
  if (decimais.replace(/0+$/, "").length > 3) {
    return { ok: false, erro: "Use no máximo três casas depois da vírgula." };
  }

  const milesimos = Number(paraEscala(numero, 3));
  if (milesimos > LIMITE_MILESIMOS) {
    return { ok: false, erro: "Quantidade grande demais. Confira o número." };
  }
  return { ok: true, milesimos };
}

/**
 * Converte as parcelas para a unidade base e soma.
 *
 * Recusa apresentação que não pertence ao insumo e fator que não é positivo:
 * os dois casos produziriam um total que parece certo e não é.
 */
export function converterParcelas(
  parcelas: Parcela[],
  apresentacoes: Apresentacao[],
): Conversao {
  const porId = new Map(apresentacoes.map((a) => [a.id, a]));
  const convertidas: ParcelaConvertida[] = [];
  let total = 0;

  for (const parcela of parcelas) {
    if (!Number.isInteger(parcela.milesimos) || parcela.milesimos < 0) {
      return { ok: false, erro: "Quantidade inválida." };
    }
    // Parcela zerada não conta nem aparece na memória: "0 × Fardo" é ruído.
    if (parcela.milesimos === 0) continue;

    const apresentacao = porId.get(parcela.apresentacaoId);
    if (!apresentacao) {
      return {
        ok: false,
        erro: "Esta embalagem não está cadastrada para este insumo.",
      };
    }

    const fatorExato = emCustoExato(apresentacao.fator);
    if (fatorExato <= 0) {
      return {
        ok: false,
        erro: `A embalagem "${apresentacao.rotulo}" está sem a quantidade que cabe nela.`,
      };
    }

    const subtotal = multiplicarPorFator(parcela.milesimos, fatorExato);
    total += subtotal;
    convertidas.push({
      ...parcela,
      rotulo: apresentacao.rotulo,
      fatorExato,
      subtotalMilesimos: subtotal,
    });
  }

  if (total > LIMITE_MILESIMOS) {
    return { ok: false, erro: "Total grande demais. Confira os números." };
  }

  return { ok: true, totalMilesimos: total, parcelas: convertidas };
}

const qtd = (milesimos: number) => formatarQuantidade(milesimos / 1000);

/**
 * A memória da conversão, para a tela e para a conferência:
 *
 *     "2 × Fardo c/ 12 + 5 un = 29 un"
 *     "3 × Bisnaga 1,5 kg + 0,4 kg = 4,9 kg"
 *     "12,35 kg + 11,98 kg + 1,25 kg = 25,58 kg"     (peças de peso variável)
 *
 * Uma parcela só, na unidade base, não precisa de memória: "29 un" já é a
 * conta inteira.
 */
export function memoriaDaConversao(
  parcelas: Pick<
    ParcelaConvertida,
    "apresentacaoId" | "rotulo" | "milesimos"
  >[],
  totalMilesimos: number,
  unidade: string,
) {
  const un = sigla(unidade);
  const visiveis = parcelas.filter((p) => p.milesimos !== 0);

  if (visiveis.length === 0) return `${qtd(totalMilesimos)} ${un}`;
  if (visiveis.length === 1 && visiveis[0].apresentacaoId === null) {
    return `${qtd(totalMilesimos)} ${un}`;
  }

  const termos = visiveis.map((p) =>
    p.apresentacaoId === null
      ? `${qtd(p.milesimos)} ${un}`
      : `${qtd(p.milesimos)} × ${p.rotulo}`,
  );
  return `${termos.join(" + ")} = ${qtd(totalMilesimos)} ${un}`;
}

/**
 * A contagem parece ter sido feita na unidade errada?
 *
 * O erro mais caro da contagem não é errar por pouco — é contar 4 fardos e
 * digitar "4" no campo de unidades, ou pesar em gramas um insumo que o
 * sistema mede em quilos. A diferença sai enorme, e quem confere precisa
 * saber que o provável é a unidade, e não um sumiço de 44 latas.
 *
 * Devolve a explicação quando a razão entre contado e esperado bate (com 5%
 * de folga) com o fator de alguma embalagem, ou com mil.
 */
export function conversaoSuspeita(
  esperadoMilesimos: number,
  contadoMilesimos: number,
  apresentacoes: Apresentacao[],
): string | null {
  if (esperadoMilesimos <= 0 || contadoMilesimos <= 0) return null;

  const razao = contadoMilesimos / esperadoMilesimos;
  const perto = (alvo: number) => Math.abs(razao - alvo) / alvo <= 0.05;

  for (const a of apresentacoes) {
    if (a.id === null) continue;
    const fator = Number(a.fator);
    if (!(fator > 0) || Math.abs(fator - 1) < 0.2) continue;

    if (perto(1 / fator)) {
      return `O contado é cerca de 1/${formatarQuantidade(fator)} do esperado — parece que "${a.rotulo}" foi contado como unidade solta.`;
    }
    if (perto(fator)) {
      return `O contado é cerca de ${formatarQuantidade(fator)}× o esperado — parece que a unidade solta foi lançada como "${a.rotulo}".`;
    }
  }

  if (perto(1000)) {
    return "O contado é cerca de mil vezes o esperado — parece gramas (ou mililitros) lançados como quilos (ou litros).";
  }
  if (perto(1 / 1000)) {
    return "O contado é cerca de um milésimo do esperado — parece quilos (ou litros) lançados como gramas (ou mililitros).";
  }
  return null;
}
