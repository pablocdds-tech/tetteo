import { fatia, pontosBase, somar } from "@/lib/exato";

/**
 * A APURAÇÃO DO CMV — a única.
 *
 * Estoque e Financeiro mostram o mesmo número porque leem a mesma função.
 * Nenhuma tela refaz esta conta; quem precisa do CMV pede aqui.
 *
 * ---------------------------------------------------------------------------
 * A FÓRMULA.
 *
 *     consumo = estoque inicial
 *             + compras recebidas − devoluções
 *             + o que a produção entregou − o que a produção consumiu
 *             − estoque final
 *
 * Ela não pergunta o que foi vendido. Tudo que saiu — vendido, queimado,
 * vencido, comido pela equipe — simplesmente não está no estoque final. O
 * número sai líquido, e é por isso que ele vale mesmo sem ficha técnica.
 *
 * A linha da PRODUÇÃO existe para o custo não ser contado duas vezes. Dez
 * quilos de carne crua que viraram 5,8 kg de carne preparada não foram
 * consumidos: mudaram de forma. Na linha do cru eles saem; na do preparado,
 * entram; no total da loja, somam zero — a transformação interna se elimina
 * sozinha, e o que sobra é só o que de fato deixou a cozinha.
 *
 * ---------------------------------------------------------------------------
 * TRÊS NÚMEROS QUE NÃO SÃO O MESMO NÚMERO.
 *
 *   REAL          todo insumo com movimento foi contado e aprovado nas DUAS
 *                 viradas do período. O consumo é medido.
 *
 *   ESTIMADO      falta contagem de pelo menos um item. Para esses, assume-se
 *                 que o estoque não mudou — o que entrou foi consumido. A tela
 *                 diz quanto do número foi medido e quanto foi suposto.
 *
 *   INDISPONÍVEL  não há contagem nem compra que sirva de base. Não existe
 *                 número, e a tela diz o que falta — nunca mostra 0%.
 *
 * A fronteira entre REAL e ESTIMADO é dura de propósito. Uma contagem cíclica
 * que pegou só a mussarela e as carnes mede 80% do custo — e 80% medido não é
 * um CMV real: os outros 20% podem ter dobrado. Chamar isso de real seria
 * exatamente a falsa sensação de fechamento que esta regra existe para evitar.
 * ---------------------------------------------------------------------------
 *
 * Tudo aqui é inteiro: centavos e milésimos. Ver `lib/exato.ts`.
 */

/** Uma quantidade e o que ela vale. */
export type Saldo = { milesimos: number; centavos: number };

export const SALDO_ZERO: Saldo = { milesimos: 0, centavos: 0 };

/** O que aconteceu com um insumo no período. */
export type InsumoNoPeriodo = {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;

  /** O inventário aprovado na virada inicial. `null` = ninguém contou. */
  inicial: Saldo | null;
  /** O inventário aprovado na virada final. */
  final: Saldo | null;

  /** Notas recebidas no período. */
  compras: Saldo;
  /** Devoluções ao fornecedor, em valor positivo. */
  devolucoes: Saldo;

  /** O que a produção ENTREGOU deste insumo (ele é o produto). */
  produzido: Saldo;
  /** O que a produção CONSUMIU deste insumo (ele é o ingrediente). */
  usadoEmProducao: Saldo;

  /** Saídas registradas no razão, em centavos. Já estão dentro do consumo. */
  perdas: number;
  quebras: number;
  consumoInterno: number;
  doacoes: number;

  /**
   * O sistema acha que há saldo deste insumo. Sem contagem, é estoque que
   * ninguém mediu — e basta isso para o período não ser REAL.
   */
  temSaldoNoSistema: boolean;
};

/** As decisões de quem manda sobre o que entra no número. */
export type RegrasDoCmv = {
  metaBps: number;
  categoriasForaDoCmv: string[];
  categoriasDeEmbalagem: string[];
  embalagensNoCmv: boolean;
  consumoInternoNoCmv: boolean;
  doacoesNoCmv: boolean;
};

export const REGRAS_PADRAO: RegrasDoCmv = {
  // 38% é a referência gerencial de partida do Vitaliano. Vale enquanto
  // ninguém gravar outra — e nunca sobrescreve a que alguém gravou.
  metaBps: 3800,
  categoriasForaDoCmv: [],
  categoriasDeEmbalagem: [],
  embalagensNoCmv: true,
  consumoInternoNoCmv: true,
  doacoesNoCmv: true,
};

export type TipoDeCmv = "REAL" | "ESTIMADO" | "INDISPONIVEL";

export type SituacaoDaLinha =
  "MEDIDO" | "SEM_INICIAL" | "SEM_FINAL" | "SEM_CONTAGEM";

export type LinhaApurada = {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  situacao: SituacaoDaLinha;
  ehEmbalagem: boolean;

  inicial: Saldo | null;
  comprasLiquidas: Saldo;
  transformacao: Saldo;
  final: Saldo | null;

  /** `null` quando a quantidade não é conhecida (linha estimada). */
  consumoMilesimos: number | null;
  /** Medido, ou suposto igual ao que entrou. */
  consumoCentavos: number;
  /** Consumo negativo: sobrou mais do que existia. Sinal de erro. */
  negativo: boolean;
};

/** O que falta para o número ser melhor — e onde resolver. */
export type Falta = {
  codigo:
    | "SEM_INVENTARIO_INICIAL"
    | "SEM_INVENTARIO_FINAL"
    | "ITENS_SEM_CONTAGEM"
    | "SEM_BASE"
    | "CONSUMO_NEGATIVO";
  texto: string;
  quantidade: number;
  acao: { rotulo: string; rota: string };
};

export type Apuracao = {
  tipo: TipoDeCmv;
  /** Como o número foi obtido, em uma frase para a tela. */
  metodo: string;

  // ---- A memória de cálculo (linhas MEDIDAS), em centavos ----
  estoqueInicial: number;
  compras: number;
  devolucoes: number;
  comprasLiquidas: number;
  /** Deve ser zero no total da loja; diferente disso é aviso. */
  transformacaoLiquida: number;
  estoqueFinal: number;

  /** Medido por contagem nas duas viradas. */
  consumoMedido: number;
  /** Suposto: compras de itens sem contagem. */
  consumoEstimado: number;
  consumoTotal: number;

  /** Saídas registradas — JÁ ESTÃO dentro do consumo total. */
  saidas: {
    perdas: number;
    quebras: number;
    consumoInterno: number;
    doacoes: number;
  };

  /** O que saiu do número por decisão da configuração. */
  foraDoCmv: { embalagens: number; consumoInterno: number; doacoes: number };

  /** O CMV do período. `null` quando indisponível. */
  cmv: number | null;

  /** Quanto do consumo total foi MEDIDO. */
  coberturaBps: number | null;
  itens: { medidos: number; semContagem: number; foraDoEscopo: number };

  faltas: Falta[];
  linhas: LinhaApurada[];
  categorias: {
    categoria: string;
    consumo: number;
    /** Participação no consumo total. */
    participacaoBps: number | null;
    temEstimativa: boolean;
  }[];
  suspeitas: LinhaApurada[];
};

const SEM_CATEGORIA = "Sem categoria";

function subtrair(a: Saldo, b: Saldo): Saldo {
  return {
    milesimos: a.milesimos - b.milesimos,
    centavos: a.centavos - b.centavos,
  };
}

const temAlgo = (s: Saldo) => s.milesimos !== 0 || s.centavos !== 0;

function plural(n: number, um: string, varios: string) {
  return n === 1 ? um : varios;
}

/**
 * Apura o CMV de um período.
 *
 * @param insumos  o que aconteceu com cada insumo — já restrito à unidade e
 *                 ao período por quem chama
 * @param regras   a configuração da unidade
 */
export function apurarCmv(
  insumos: InsumoNoPeriodo[],
  regras: RegrasDoCmv = REGRAS_PADRAO,
): Apuracao {
  const fora = new Set(regras.categoriasForaDoCmv);
  const embalagens = new Set(regras.categoriasDeEmbalagem);

  const linhas: LinhaApurada[] = [];
  let foraDoEscopo = 0;

  const saidas = { perdas: 0, quebras: 0, consumoInterno: 0, doacoes: 0 };
  let houveInicial = false;
  let houveFinal = false;

  for (const i of insumos) {
    if (i.categoria && fora.has(i.categoria)) {
      foraDoEscopo += 1;
      continue;
    }

    const comprasLiquidas = subtrair(i.compras, i.devolucoes);
    const transformacao = subtrair(i.produzido, i.usadoEmProducao);

    // Insumo que não existe no período — sem contagem, sem compra, sem
    // produção e sem saldo — não é "não contado": não há o que contar.
    const relevante =
      i.inicial !== null ||
      i.final !== null ||
      temAlgo(comprasLiquidas) ||
      temAlgo(i.produzido) ||
      temAlgo(i.usadoEmProducao) ||
      i.temSaldoNoSistema;
    if (!relevante) continue;

    if (i.inicial) houveInicial = true;
    if (i.final) houveFinal = true;

    const situacao: SituacaoDaLinha =
      i.inicial && i.final
        ? "MEDIDO"
        : i.final
          ? "SEM_INICIAL"
          : i.inicial
            ? "SEM_FINAL"
            : "SEM_CONTAGEM";

    let consumoMilesimos: number | null = null;
    let consumoCentavos: number;

    if (i.inicial && i.final) {
      consumoMilesimos =
        i.inicial.milesimos +
        comprasLiquidas.milesimos +
        transformacao.milesimos -
        i.final.milesimos;
      consumoCentavos =
        i.inicial.centavos +
        comprasLiquidas.centavos +
        transformacao.centavos -
        i.final.centavos;
    } else {
      // SEM CONTAGEM NAS DUAS PONTAS: supõe-se que o estoque não mudou, então
      // o que entrou (comprado ou produzido) foi o que saiu. Nunca negativo —
      // um item só usado em produção, sem compra no período, saiu de um
      // estoque que ninguém mediu, e "consumo negativo" ali seria inventar
      // uma sobra.
      consumoCentavos = Math.max(
        0,
        comprasLiquidas.centavos + transformacao.centavos,
      );
    }

    saidas.perdas += i.perdas;
    saidas.quebras += i.quebras;
    saidas.consumoInterno += i.consumoInterno;
    saidas.doacoes += i.doacoes;

    linhas.push({
      insumoId: i.insumoId,
      nome: i.nome,
      categoria: i.categoria,
      unidade: i.unidade,
      situacao,
      ehEmbalagem: !!i.categoria && embalagens.has(i.categoria),
      inicial: i.inicial,
      comprasLiquidas,
      transformacao,
      final: i.final,
      consumoMilesimos,
      consumoCentavos,
      negativo: situacao === "MEDIDO" && consumoCentavos < 0,
    });
  }

  linhas.sort(
    (a, b) =>
      b.consumoCentavos - a.consumoCentavos ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );

  const medidas = linhas.filter((l) => l.situacao === "MEDIDO");
  const naoMedidas = linhas.filter((l) => l.situacao !== "MEDIDO");

  const consumoMedido = somar(medidas.map((l) => l.consumoCentavos));
  const consumoEstimado = somar(naoMedidas.map((l) => l.consumoCentavos));
  const consumoTotal = consumoMedido + consumoEstimado;

  const tipo: TipoDeCmv =
    linhas.length === 0
      ? "INDISPONIVEL"
      : naoMedidas.length === 0
        ? "REAL"
        : medidas.length > 0 || consumoEstimado > 0
          ? "ESTIMADO"
          : "INDISPONIVEL";

  const consumoDasEmbalagens = somar(
    linhas.filter((l) => l.ehEmbalagem).map((l) => l.consumoCentavos),
  );
  const foraDoCmv = {
    embalagens: regras.embalagensNoCmv ? 0 : consumoDasEmbalagens,
    consumoInterno: regras.consumoInternoNoCmv ? 0 : saidas.consumoInterno,
    doacoes: regras.doacoesNoCmv ? 0 : saidas.doacoes,
  };

  const cmv =
    tipo === "INDISPONIVEL"
      ? null
      : consumoTotal -
        foraDoCmv.embalagens -
        foraDoCmv.consumoInterno -
        foraDoCmv.doacoes;

  // ---- O que falta, e onde resolver ----
  const faltas: Falta[] = [];
  if (tipo === "INDISPONIVEL") {
    faltas.push({
      codigo: "SEM_BASE",
      texto:
        "Não há contagem aprovada nem nota de entrada neste período para servir de base.",
      quantidade: 0,
      acao: { rotulo: "Abrir contagens", rota: "/estoque/contagens" },
    });
  } else {
    if (!houveInicial) {
      faltas.push({
        codigo: "SEM_INVENTARIO_INICIAL",
        texto: "Falta o inventário aprovado do começo do período.",
        quantidade: naoMedidas.length,
        acao: { rotulo: "Ver contagens", rota: "/estoque/contagens" },
      });
    }
    if (!houveFinal) {
      faltas.push({
        codigo: "SEM_INVENTARIO_FINAL",
        texto: "Falta o inventário aprovado do fim do período.",
        quantidade: naoMedidas.length,
        acao: { rotulo: "Contar agora", rota: "/estoque/contagens" },
      });
    }
    if (houveInicial && houveFinal && naoMedidas.length > 0) {
      faltas.push({
        codigo: "ITENS_SEM_CONTAGEM",
        texto: `${naoMedidas.length} ${plural(naoMedidas.length, "item ficou", "itens ficaram")} sem contagem em uma das viradas — o consumo ${plural(naoMedidas.length, "dele", "deles")} foi suposto igual ao que entrou.`,
        quantidade: naoMedidas.length,
        acao: { rotulo: "Ver contagens", rota: "/estoque/contagens" },
      });
    }
  }

  const suspeitas = linhas.filter((l) => l.negativo);
  if (suspeitas.length > 0) {
    faltas.push({
      codigo: "CONSUMO_NEGATIVO",
      texto: `${suspeitas.length} ${plural(suspeitas.length, "item saiu", "itens saíram")} com consumo negativo: sobrou mais do que existia. Costuma ser contagem errada, embalagem convertida errado ou nota que não foi lançada.`,
      quantidade: suspeitas.length,
      acao: { rotulo: "Ver entradas", rota: "/estoque/entradas" },
    });
  }

  // ---- Por categoria ----
  const porCategoria = new Map<
    string,
    { consumo: number; temEstimativa: boolean }
  >();
  for (const l of linhas) {
    const chave = l.categoria?.trim() || SEM_CATEGORIA;
    const atual = porCategoria.get(chave) ?? {
      consumo: 0,
      temEstimativa: false,
    };
    atual.consumo += l.consumoCentavos;
    if (l.situacao !== "MEDIDO") atual.temEstimativa = true;
    porCategoria.set(chave, atual);
  }

  return {
    tipo,
    metodo: descreverMetodo(tipo, medidas.length, naoMedidas.length),
    estoqueInicial: somar(medidas.map((l) => l.inicial!.centavos)),
    compras: somar(
      insumosDasLinhas(insumos, medidas).map((i) => i.compras.centavos),
    ),
    devolucoes: somar(
      insumosDasLinhas(insumos, medidas).map((i) => i.devolucoes.centavos),
    ),
    comprasLiquidas: somar(medidas.map((l) => l.comprasLiquidas.centavos)),
    transformacaoLiquida: somar(linhas.map((l) => l.transformacao.centavos)),
    estoqueFinal: somar(medidas.map((l) => l.final!.centavos)),
    consumoMedido,
    consumoEstimado,
    consumoTotal,
    saidas,
    foraDoCmv,
    cmv,
    coberturaBps:
      tipo === "INDISPONIVEL"
        ? null
        : consumoTotal > 0
          ? pontosBase(Math.max(0, consumoMedido), consumoTotal)
          : naoMedidas.length === 0
            ? 10_000
            : null,
    itens: {
      medidos: medidas.length,
      semContagem: naoMedidas.length,
      foraDoEscopo,
    },
    faltas,
    linhas,
    categorias: [...porCategoria]
      .map(([categoria, v]) => ({
        categoria,
        consumo: v.consumo,
        participacaoBps: pontosBase(Math.max(0, v.consumo), consumoTotal),
        temEstimativa: v.temEstimativa,
      }))
      .sort((a, b) => b.consumo - a.consumo),
    suspeitas,
  };
}

function insumosDasLinhas(insumos: InsumoNoPeriodo[], linhas: LinhaApurada[]) {
  const ids = new Set(linhas.map((l) => l.insumoId));
  return insumos.filter((i) => ids.has(i.insumoId));
}

function descreverMetodo(tipo: TipoDeCmv, medidos: number, supostos: number) {
  if (tipo === "REAL") {
    return "Estoque inicial + compras recebidas − devoluções − estoque final, com inventário aprovado de todos os itens nas duas viradas.";
  }
  if (tipo === "ESTIMADO") {
    return medidos > 0
      ? `${medidos} ${plural(medidos, "item medido", "itens medidos")} por contagem nas duas viradas; ${supostos} sem contagem, com o consumo suposto igual ao que entrou no período.`
      : "Sem inventário nas duas viradas: o consumo foi suposto igual às compras recebidas no período. Vale como ordem de grandeza, não como apuração.";
  }
  return "Sem contagem aprovada e sem nota de entrada no período.";
}

// ---------------------------------------------------------------------------
// O INDICADOR — o CMV contra a receita e contra a meta
// ---------------------------------------------------------------------------

/**
 * Quantos pontos acima da meta ainda é "atenção" e não "problema". Dois
 * pontos percentuais: numa casa de R$ 200 mil por mês, são R$ 4 mil.
 */
export const MARGEM_DE_ATENCAO_BPS = 200;

export type SituacaoDoCmv = "DENTRO" | "ATENCAO" | "ACIMA" | "SEM_DADO";

export type IndicadorDeCmv = {
  cmv: number | null;
  receita: number | null;
  /** CMV ÷ receita. `null` sem CMV ou sem receita — nunca zero. */
  percentualBps: number | null;
  metaBps: number;
  /** Percentual − meta, em pontos-base. Positivo é acima da meta. */
  desvioBps: number | null;
  /** Quanto o CMV passou do que a meta permitiria, em centavos. */
  impactoAcimaDaMeta: number | null;
  situacao: SituacaoDoCmv;
};

/**
 * O CMV como percentual da receita, contra a meta.
 *
 *     CMV R$ 30.000 ÷ receita R$ 75.000 = 40%
 *     meta 38%   → desvio +2 pontos percentuais
 *     38% de R$ 75.000 = R$ 28.500 → R$ 1.500 acima da meta
 */
export function indicadorDeCmv(
  cmv: number | null,
  receita: number | null,
  metaBps: number,
): IndicadorDeCmv {
  const percentualBps =
    cmv === null || receita === null ? null : pontosBase(cmv, receita);

  if (percentualBps === null || cmv === null || receita === null) {
    return {
      cmv,
      receita,
      percentualBps: null,
      metaBps,
      desvioBps: null,
      impactoAcimaDaMeta: null,
      situacao: "SEM_DADO",
    };
  }

  const desvioBps = percentualBps - metaBps;
  const permitido = fatia(receita, metaBps);

  return {
    cmv,
    receita,
    percentualBps,
    metaBps,
    desvioBps,
    impactoAcimaDaMeta: Math.max(0, cmv - permitido),
    situacao:
      desvioBps <= 0
        ? "DENTRO"
        : desvioBps <= MARGEM_DE_ATENCAO_BPS
          ? "ATENCAO"
          : "ACIMA",
  };
}

/**
 * Junta vários períodos, ou várias lojas, num indicador só.
 *
 * SOMA OS VALORES e divide uma vez. Nunca tira a média dos percentuais: uma
 * semana de R$ 10 mil com 50% e outra de R$ 90 mil com 30% dão 32%, não 40%.
 * A média simples daria à semana fraca o mesmo peso da forte.
 *
 * Se alguma parte não tem CMV ou não tem receita, o conjunto não tem
 * percentual — somar só as partes que têm dado produziria um número bonito
 * sobre um pedaço da operação.
 */
export function consolidarIndicadores(
  partes: { cmv: number | null; receita: number | null }[],
  metaBps: number,
): IndicadorDeCmv {
  if (partes.length === 0) return indicadorDeCmv(null, null, metaBps);

  const cmvCompleto = partes.every((p) => p.cmv !== null);
  const receitaCompleta = partes.every((p) => p.receita !== null);

  return indicadorDeCmv(
    cmvCompleto ? somar(partes.map((p) => p.cmv!)) : null,
    receitaCompleta ? somar(partes.map((p) => p.receita!)) : null,
    metaBps,
  );
}

/** O pior tipo entre as partes: uma estimada torna o conjunto estimado. */
export function tipoDoConjunto(tipos: TipoDeCmv[]): TipoDeCmv {
  if (tipos.length === 0 || tipos.includes("INDISPONIVEL")) {
    return "INDISPONIVEL";
  }
  return tipos.includes("ESTIMADO") ? "ESTIMADO" : "REAL";
}

// ---------------------------------------------------------------------------
// O CMV TEÓRICO — o que as fichas dizem que deveria ter saído
// ---------------------------------------------------------------------------

export type CmvTeorico = {
  /** Custo das receitas do que foi vendido, já sem os estornos. */
  custo: number | null;
  /** Receita das vendas que TÊM custo de ficha baixado. */
  receitaCoberta: number;
  /** Quanto da receita do período tem custo teórico. */
  coberturaBps: number | null;
  /** Custo ÷ receita coberta. Só compara com o real se a cobertura for alta. */
  percentualBps: number | null;
  /** Por que não há número, quando não há. */
  motivo: string | null;
};

/**
 * O CMV teórico a partir das baixas de receita que o PDV gravou.
 *
 * Cada venda do PDV do Tetteo baixa os ingredientes da ficha com o custo
 * congelado daquele dia, e o cancelamento devolve. O teórico é a soma disso.
 *
 * Venda que chega de fora sem ficha vinculada (a Saipos, hoje) NÃO TEM custo
 * teórico. A cobertura diz quanto da receita ficou sem — e o percentual é
 * calculado só sobre a parte coberta, nunca extrapolado para o todo.
 */
export function apurarTeorico(dados: {
  custoDasVendas: number;
  custoDosEstornos: number;
  receitaCoberta: number;
  receitaTotal: number | null;
}): CmvTeorico {
  const custo = dados.custoDasVendas - dados.custoDosEstornos;
  const temBaixa = dados.custoDasVendas > 0 || dados.receitaCoberta > 0;

  if (!temBaixa) {
    return {
      custo: null,
      receitaCoberta: 0,
      coberturaBps: dados.receitaTotal && dados.receitaTotal > 0 ? 0 : null,
      percentualBps: null,
      motivo:
        "Nenhuma venda do período tem ficha técnica baixada no estoque. As vendas que chegam da Saipos ainda não são ligadas às fichas.",
    };
  }

  return {
    custo,
    receitaCoberta: dados.receitaCoberta,
    coberturaBps:
      dados.receitaTotal === null
        ? null
        : pontosBase(dados.receitaCoberta, dados.receitaTotal),
    percentualBps: pontosBase(custo, dados.receitaCoberta),
    motivo: null,
  };
}
