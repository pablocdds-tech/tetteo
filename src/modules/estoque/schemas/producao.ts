import {
  custoUnitarioDe,
  dividir,
  pontosBase,
  somar,
  valorDaQuantidade,
} from "@/lib/exato";

/**
 * A CONTA DA PRODUÇÃO — o que entra na panela, o que sai dela, e quanto vale.
 *
 * Funções puras, sem banco e sem fração: quantidade em milésimos, custo em
 * décimos de milésimo de real, dinheiro em centavos (`lib/exato`). A tela usa
 * esta mesma função para mostrar o custo AO VIVO e o servidor a repete antes
 * de gravar — quem digita vê exatamente o número que vai para o estoque.
 *
 * A regra que tudo aqui existe para garantir:
 *
 *     soma do custo das saídas + perda extraordinária = custo dos insumos
 *
 * no centavo. O custo não se cria nem se perde na panela. Se a soma das
 * saídas passasse um centavo do que entrou, esse centavo seria estoque
 * inventado; se faltasse, seria custo que sumiu sem virar perda nem produto.
 *
 * DUAS PERDAS QUE NÃO SÃO A MESMA:
 *
 *   perda de processo   a carne que encolhe ao cozinhar. Está no RENDIMENTO
 *                       e fica dentro do custo do preparado — é por isso que
 *                       o quilo preparado custa mais que o cru.
 *   perda extraordinária  queimou, caiu, estragou no meio. SAI do custo do
 *                       produto e vira perda à vista. Sem isso, o erro de um
 *                       dia encareceria o prato de todos os outros.
 */

export type UnidadeDeMedida = "KG" | "G" | "L" | "ML" | "UN";

/** Como o custo se reparte quando a produção tem mais de uma saída. */
export type CriterioDeCusto = "POR_QUANTIDADE" | "POR_PESO";

export type EntradaDaProducao = {
  insumoId: string;
  unidade: UnidadeDeMedida;
  /** Tudo o que foi tirado do estoque para esta produção. */
  milesimos: number;
  /** O custo médio do insumo, congelado na hora. */
  custoExato: number;
  /** Quanto DESTE insumo se perdeu fora do normal. Faz parte de `milesimos`. */
  perdaMilesimos: number;
};

export type SaidaDaProducao = {
  insumoId: string;
  unidade: UnidadeDeMedida;
  milesimos: number;
  /**
   * O peso desta saída na divisão do custo, quando o critério é POR_PESO.
   * Inteiro, em qualquer escala — só a proporção importa. Zero é permitido:
   * "as aparas não carregam custo" é uma decisão legítima.
   */
  peso?: number | null;
};

export type DadosDaProducao = {
  entradas: EntradaDaProducao[];
  saidas: SaidaDaProducao[];
  criterio: CriterioDeCusto;
  rendimentoEsperadoBps: number | null;
};

export type SaidaCalculada = {
  insumoId: string;
  milesimos: number;
  /** A fatia do custo total, em centavos. */
  custoCentavos: number;
  /** Custo por unidade-base (4 casas). */
  custoUnitarioExato: number;
  /** Quanto do custo total veio para esta saída, em pontos-base. */
  participacaoBps: number | null;
};

export type EntradaCalculada = {
  insumoId: string;
  custoCentavos: number;
  perdaCentavos: number;
};

export type ProducaoCalculada = {
  entradas: EntradaCalculada[];
  saidas: SaidaCalculada[];
  custoDosInsumosCentavos: number;
  custoDaPerdaCentavos: number;
  /** custoDosInsumos − custoDaPerda: o que as saídas passam a valer. */
  custoTotalCentavos: number;
  /**
   * Soma das saídas ÷ soma das entradas que foram para o produto. `null`
   * quando não se medem igual (farinha em kg, disco em unidade): rendimento
   * em % não existe ali, e inventar um seria pior que dizer que não há.
   */
  rendimentoBps: number | null;
  /** Real − esperado, em pontos-base. Negativo = rendeu menos. */
  desvioBps: number | null;
  /**
   * Quanto entrou para o produto, em milésimos da unidade de CADA saída (na
   * ordem das saídas). `null` onde a saída não se mede como as entradas.
   */
  baseDeCadaSaida: (number | null)[];
  /** Algum insumo entrou sem custo conhecido: o custo do produto está a menor. */
  insumosSemCusto: string[];
};

export type ResultadoDaProducao =
  { ok: true; producao: ProducaoCalculada } | { ok: false; erro: string };

type Familia = "PESO" | "VOLUME" | "UNIDADE";

/** A família e quantos "milésimos da menor unidade" cabem num milésimo desta. */
const MEDIDA: Record<UnidadeDeMedida, { familia: Familia; fator: number }> = {
  KG: { familia: "PESO", fator: 1000 },
  G: { familia: "PESO", fator: 1 },
  L: { familia: "VOLUME", fator: 1000 },
  ML: { familia: "VOLUME", fator: 1 },
  UN: { familia: "UNIDADE", fator: 1 },
};

/** A família comum de uma lista de unidades, ou `null` se há mais de uma. */
function familiaComum(unidades: UnidadeDeMedida[]): Familia | null {
  const familias = new Set(unidades.map((u) => MEDIDA[u].familia));
  return familias.size === 1 ? [...familias][0] : null;
}

/** Quantidade na menor unidade da família (grama ou mililitro, em milésimos). */
const naMenorUnidade = (milesimos: number, unidade: UnidadeDeMedida) =>
  milesimos * MEDIDA[unidade].fator;

/**
 * Dá para repartir POR QUANTIDADE? Só quando todas as saídas se medem na
 * mesma família — somar quilo de bife com unidade de espeto não é uma
 * proporção, é um número sem sentido.
 */
export function aceitaPorQuantidade(saidas: { unidade: UnidadeDeMedida }[]) {
  return (
    saidas.length > 0 && familiaComum(saidas.map((s) => s.unidade)) !== null
  );
}

/**
 * O RENDIMENTO: soma das saídas ÷ soma do que entrou PARA O PRODUTO.
 *
 * Só existe quando o que entra e o que sai se pesam (ou se medem em litro) do
 * mesmo jeito. "Unidade" não entra: 10 discos a partir de 10 bolinhas daria
 * 100% sem dizer nada sobre a massa.
 *
 * Separada da conta do custo porque o histórico a refaz a partir dos
 * movimentos gravados, sem precisar saber como o custo foi dividido.
 */
export function rendimentoDaProducao(
  entradas: Pick<
    EntradaDaProducao,
    "unidade" | "milesimos" | "perdaMilesimos"
  >[],
  saidas: Pick<SaidaDaProducao, "unidade" | "milesimos">[],
): { rendimentoBps: number | null; baseDeCadaSaida: (number | null)[] } {
  const familiaDasEntradas = familiaComum(entradas.map((e) => e.unidade));
  const familiaDasSaidas = familiaComum(saidas.map((s) => s.unidade));
  const entrouParaOProduto = somar(
    entradas.map((e) =>
      naMenorUnidade(e.milesimos - e.perdaMilesimos, e.unidade),
    ),
  );
  const medeComoAsEntradas = (familia: Familia | null) =>
    familiaDasEntradas !== null &&
    familiaDasEntradas !== "UNIDADE" &&
    familia === familiaDasEntradas;

  return {
    rendimentoBps: medeComoAsEntradas(familiaDasSaidas)
      ? pontosBase(
          somar(saidas.map((s) => naMenorUnidade(s.milesimos, s.unidade))),
          entrouParaOProduto,
        )
      : null,
    baseDeCadaSaida: saidas.map((s) =>
      medeComoAsEntradas(MEDIDA[s.unidade].familia)
        ? Number(
            dividir(
              BigInt(entrouParaOProduto),
              BigInt(MEDIDA[s.unidade].fator),
            ),
          )
        : null,
    ),
  };
}

const inteiroNaoNegativo = (v: number) => Number.isInteger(v) && v >= 0;

export function calcularProducao(dados: DadosDaProducao): ResultadoDaProducao {
  const { entradas, saidas } = dados;

  if (entradas.length === 0) {
    return { ok: false, erro: "Informe ao menos um insumo que entrou." };
  }
  if (saidas.length === 0) {
    return {
      ok: false,
      erro: "Informe o que a produção rendeu. Sem saída, o que saiu do estoque é perda, não produção.",
    };
  }

  const vistos = new Set<string>();
  for (const e of entradas) {
    if (vistos.has(e.insumoId)) {
      return {
        ok: false,
        erro: "O mesmo insumo aparece duas vezes no que entrou. Some as quantidades numa linha só.",
      };
    }
    vistos.add(e.insumoId);
    if (!inteiroNaoNegativo(e.milesimos) || e.milesimos === 0) {
      return {
        ok: false,
        erro: "A quantidade de cada insumo que entrou precisa ser maior que zero.",
      };
    }
    if (!inteiroNaoNegativo(e.custoExato)) {
      return { ok: false, erro: "Custo de insumo inválido." };
    }
    if (!inteiroNaoNegativo(e.perdaMilesimos)) {
      return { ok: false, erro: "A perda não pode ser negativa." };
    }
    if (e.perdaMilesimos > e.milesimos) {
      return {
        ok: false,
        erro: "A perda fora do normal não pode ser maior do que o que entrou.",
      };
    }
  }

  const saidasVistas = new Set<string>();
  for (const s of saidas) {
    if (saidasVistas.has(s.insumoId)) {
      return {
        ok: false,
        erro: "O mesmo produto aparece duas vezes no que saiu. Some as quantidades numa linha só.",
      };
    }
    saidasVistas.add(s.insumoId);
    if (vistos.has(s.insumoId)) {
      return {
        ok: false,
        erro: "Um insumo não pode entrar e sair da mesma produção. O que se produz é outro insumo (cru → preparado).",
      };
    }
    if (!inteiroNaoNegativo(s.milesimos) || s.milesimos === 0) {
      return {
        ok: false,
        erro: "A quantidade de cada saída precisa ser maior que zero.",
      };
    }
  }

  // O que sobrou para virar produto: se TUDO se perdeu, não houve produção.
  if (entradas.every((e) => e.perdaMilesimos === e.milesimos)) {
    return {
      ok: false,
      erro: "Tudo o que entrou foi marcado como perdido. Registre como perda, não como produção.",
    };
  }

  // --- o custo -------------------------------------------------------------
  // Uma conta por linha, arredondada uma vez; o total é a soma das linhas,
  // para quem soma a coluna na calculadora chegar no mesmo número.
  //
  // Cada insumo vira DOIS movimentos no razão quando há perda: o que foi para
  // o produto e o que se perdeu. O custo do insumo é a soma desses dois,
  // arredondados em separado — assim o que esta função diz e o que a lista de
  // movimentos soma são o mesmo número, e não números a um centavo um do outro.
  const entradasCalculadas = entradas.map((e) => {
    const perdaCentavos = valorDaQuantidade(e.perdaMilesimos, e.custoExato);
    return {
      insumoId: e.insumoId,
      custoCentavos:
        valorDaQuantidade(e.milesimos - e.perdaMilesimos, e.custoExato) +
        perdaCentavos,
      perdaCentavos,
    };
  });
  const custoDosInsumosCentavos = somar(
    entradasCalculadas.map((e) => e.custoCentavos),
  );
  const custoDaPerdaCentavos = somar(
    entradasCalculadas.map((e) => e.perdaCentavos),
  );
  const custoTotalCentavos = custoDosInsumosCentavos - custoDaPerdaCentavos;

  // --- a divisão entre as saídas ------------------------------------------
  let pesos: number[];
  if (dados.criterio === "POR_PESO") {
    pesos = saidas.map((s) => s.peso ?? 0);
    if (pesos.some((p) => !inteiroNaoNegativo(p))) {
      return {
        ok: false,
        erro: "O peso de cada saída precisa ser um número positivo.",
      };
    }
    if (somar(pesos) === 0) {
      return {
        ok: false,
        erro: "Informe o peso de ao menos uma saída para dividir o custo.",
      };
    }
  } else {
    if (!aceitaPorQuantidade(saidas)) {
      return {
        ok: false,
        erro: "As saídas se medem em unidades diferentes (peso, volume, unidade). Informe quanto do custo vai para cada uma.",
      };
    }
    pesos = saidas.map((s) => naMenorUnidade(s.milesimos, s.unidade));
  }

  const totalDosPesos = BigInt(somar(pesos));
  const fatias = pesos.map((p) =>
    Number(dividir(BigInt(custoTotalCentavos) * BigInt(p), totalDosPesos)),
  );

  // O centavo que o arredondamento deixou sobrando (ou tirou a mais) vai para
  // a MAIOR saída: é onde um centavo menos distorce o custo por quilo.
  const sobra = custoTotalCentavos - somar(fatias);
  if (sobra !== 0) {
    let maior = 0;
    for (let i = 1; i < pesos.length; i++) {
      if (pesos[i] > pesos[maior]) maior = i;
    }
    fatias[maior] += sobra;
  }

  const saidasCalculadas: SaidaCalculada[] = saidas.map((s, i) => ({
    insumoId: s.insumoId,
    milesimos: s.milesimos,
    custoCentavos: fatias[i],
    custoUnitarioExato: custoUnitarioDe(fatias[i], s.milesimos) ?? 0,
    participacaoBps: pontosBase(fatias[i], custoTotalCentavos),
  }));

  const { rendimentoBps, baseDeCadaSaida } = rendimentoDaProducao(
    entradas,
    saidas,
  );

  return {
    ok: true,
    producao: {
      entradas: entradasCalculadas,
      saidas: saidasCalculadas,
      custoDosInsumosCentavos,
      custoDaPerdaCentavos,
      custoTotalCentavos,
      rendimentoBps,
      desvioBps:
        rendimentoBps !== null && dados.rendimentoEsperadoBps !== null
          ? rendimentoBps - dados.rendimentoEsperadoBps
          : null,
      baseDeCadaSaida,
      insumosSemCusto: entradas
        .filter((e) => e.custoExato === 0)
        .map((e) => e.insumoId),
    },
  };
}

// ---------------------------------------------------------------------------
// A MÉDIA PONDERADA — a mesma regra da nota de entrada
// ---------------------------------------------------------------------------

/**
 * O custo médio depois de uma entrada.
 *
 * É a regra de `postarNota`, em inteiros: o que já havia pesa pelo saldo, o
 * que chegou pesa pela quantidade. Sem saldo (ou sem custo anterior), a
 * entrada VIRA a média — ponderar contra zero apagaria o custo do insumo.
 */
export function mediaComAEntrada(
  saldoMilesimos: number,
  medioExato: number,
  entradaMilesimos: number,
  custoDaEntradaExato: number,
) {
  if (saldoMilesimos <= 0 || medioExato <= 0) return custoDaEntradaExato;
  return Number(
    dividir(
      BigInt(saldoMilesimos) * BigInt(medioExato) +
        BigInt(entradaMilesimos) * BigInt(custoDaEntradaExato),
      BigInt(saldoMilesimos) + BigInt(entradaMilesimos),
    ),
  );
}

/**
 * O custo médio depois de DESFAZER uma entrada (estorno): a conta acima, de
 * trás para frente. Quando não sobra saldo para carregar uma média, ou a
 * conta daria um custo negativo (a média já foi mexida por outras entradas),
 * devolve `null` — e quem chama deixa a média como está.
 */
export function mediaSemAEntrada(
  saldoMilesimos: number,
  medioExato: number,
  entradaMilesimos: number,
  custoDaEntradaExato: number,
): number | null {
  const resto = saldoMilesimos - entradaMilesimos;
  if (resto <= 0) return null;
  const valor =
    BigInt(saldoMilesimos) * BigInt(medioExato) -
    BigInt(entradaMilesimos) * BigInt(custoDaEntradaExato);
  if (valor <= 0n) return null;
  return Number(dividir(valor, BigInt(resto)));
}

// ---------------------------------------------------------------------------
// A CHAVE DO LOTE
// ---------------------------------------------------------------------------
//
// A tabela `Producao` guarda UMA saída por registro. Uma produção com três
// saídas (bife, isca, apara) vira três registros, ligados pela chave:
//
//     chave da tela        3f1c…9a
//     registros            3f1c…9a#1   3f1c…9a#2   3f1c…9a#3
//
// O prefixo antes do "#" é o LOTE. É ele que a tela manda, que torna a
// requisição repetida inofensiva (`@@unique([unidadeId, chave])`) e que
// junta as saídas de volta numa produção só na hora de listar e estornar.

const SEPARADOR = "#";

export const CHAVE_DE_LOTE = /^[A-Za-z0-9_-]{8,60}$/;

export const chaveDaSaida = (lote: string, ordem: number) =>
  `${lote}${SEPARADOR}${ordem}`;

/** O começo comum das chaves de um lote — o que se procura no banco. */
export const prefixoDoLote = (lote: string) => `${lote}${SEPARADOR}`;

export function loteDaChave(chave: string) {
  const corte = chave.lastIndexOf(SEPARADOR);
  return corte === -1 ? chave : chave.slice(0, corte);
}

export function ordemDaChave(chave: string) {
  const corte = chave.lastIndexOf(SEPARADOR);
  return corte === -1 ? 1 : Number(chave.slice(corte + 1)) || 1;
}
