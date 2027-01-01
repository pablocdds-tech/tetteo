import { formatarQuantidade } from "@/lib/numero";

import type { TipoDeMovimento } from "./movimentos";

/**
 * A SUGESTÃO DE COMPRA — e a conta que a explica.
 *
 * "Compre 25 kg" sem dizer por quê é um palpite com cara de sistema. Quem
 * compra precisa poder conferir: quanto a loja gasta por dia, quantos dias o
 * fornecedor demora, para quantos dias se quer estoque, quanto já tem. Então
 * cada sugestão sai daqui com a MEMÓRIA escrita —
 *
 *     consome 3,2 kg/dia × (2 dias de entrega + 7 de cobertura)
 *     − 7,6 kg em estoque = 21,2 kg → 1 × Caixa 25 kg
 *
 * — e quem refaz na calculadora chega no mesmo número, porque a conta usa
 * exatamente os números que a frase mostra.
 *
 * ---------------------------------------------------------------------------
 * SEM CONSUMO MEDIDO NÃO HÁ SUGESTÃO.
 *
 * Insumo que não teve saída registrada na janela não "consome zero": o
 * sistema não sabe quanto ele consome. Sugerir zero afirmaria que não precisa
 * comprar — e a loja descobriria que precisava na sexta à noite. A função
 * diz "sem histórico" e, se houver mínimo cadastrado e o saldo estiver abaixo
 * dele, sugere completar o mínimo, dizendo que foi pelo mínimo.
 * ---------------------------------------------------------------------------
 *
 * Função pura, em inteiros (milésimos). O sistema NUNCA envia pedido: isto
 * só preenche uma lista que a pessoa revisa.
 */

export const PADROES_DE_COMPRA = {
  /** Quantos dias de movimento entram na média. */
  janelaDias: 28,
  /** Dias entre pedir e chegar, quando o insumo não diz. */
  prazoEntregaDias: 2,
  /** Para quantos dias se quer estoque depois que chega. */
  coberturaDias: 7,
} as const;

/** As janelas que a tela oferece. */
export const JANELAS_DE_CONSUMO = [7, 14, 28, 56] as const;

/** Menos que isso de história e a média é de poucos dias: a tela avisa. */
export const DIAS_PARA_CONFIAR = 7;

// ---------------------------------------------------------------------------
// O CONSUMO
// ---------------------------------------------------------------------------

/**
 * Quanto um movimento CONSUMIU, em milésimos — com sinal.
 *
 * Entram as saídas de verdade (venda, perda, quebra, consumo interno,
 * doação), o que a produção usou e a DIFERENÇA DE CONTAGEM: o que faltou na
 * contagem foi consumido sem ninguém baixar — numa loja sem o PDV baixando
 * ficha técnica, é ali que está quase todo o consumo. O que sobrou abate.
 *
 * Ficam de fora: entrada, devolução ao fornecedor (compra desfeita),
 * transferência (mudou de prateleira) e entrada por produção.
 *
 * O ajuste guarda a quantidade sempre positiva e o sentido no motivo
 * ("Faltou…" / "Sobrou…"), como `fecharContagem` o grava.
 */
export function consumoDoMovimento(movimento: {
  tipo: TipoDeMovimento;
  milesimos: number;
  motivo: string | null;
}): number {
  switch (movimento.tipo) {
    case "VENDA":
    case "PERDA":
    case "QUEBRA":
    case "CONSUMO_INTERNO":
    case "DOACAO":
    case "PRODUCAO_CONSUMO":
      // O estorno de uma perda chega negativo e abate sozinho.
      return movimento.milesimos;
    case "ESTORNO_VENDA":
      return -movimento.milesimos;
    case "AJUSTE":
      return movimento.motivo?.startsWith("Sobrou")
        ? -movimento.milesimos
        : movimento.milesimos;
    default:
      return 0;
  }
}

// ---------------------------------------------------------------------------
// A SUGESTÃO
// ---------------------------------------------------------------------------

export type EmbalagemDeCompra = {
  nome: string;
  /** Quantas unidades-base cabem nela, em milésimos: caixa de 25 kg = 25000. */
  milesimos: number;
};

export type DadosParaSugerir = {
  /** A sigla da unidade-base: "kg", "un". */
  unidade: string;
  /**
   * O consumo somado na janela, em milésimos. `null` = nenhum movimento de
   * consumo registrado — que é diferente de zero.
   */
  consumidoMilesimos: number | null;
  /** Por quantos dias esse consumo foi medido (≤ janela). */
  diasMedidos: number;
  janelaDias: number;
  /** `null` = nunca teve posição nesta loja. */
  saldoMilesimos: number | null;
  /** `null` = sem mínimo cadastrado. */
  minimoMilesimos: number | null;
  prazoEntregaDias: number;
  coberturaDias: number;
  /** A embalagem de compra padrão. `null` = nenhuma cadastrada. */
  embalagem: EmbalagemDeCompra | null;
};

export type SituacaoDaSugestao =
  "COMPRAR" | "SUFICIENTE" | "SEM_HISTORICO" | "SEM_SALDO";

export const ROTULO_DA_SITUACAO: Record<SituacaoDaSugestao, string> = {
  COMPRAR: "Comprar",
  SUFICIENTE: "Estoque suficiente",
  SEM_HISTORICO: "Sem histórico",
  SEM_SALDO: "Nunca contado",
};

export type SugestaoDeCompra = {
  situacao: SituacaoDaSugestao;
  /** De onde saiu a quantidade: do consumo medido ou do mínimo cadastrado. */
  base: "CONSUMO" | "MINIMO" | null;
  /** Milésimos por dia. `null` sem consumo medido. */
  consumoDiarioMilesimos: number | null;
  /** Quanto falta, antes de arredondar para a embalagem. `null` sem sugestão. */
  faltaMilesimos: number | null;
  /** Quantas embalagens. `null` sem embalagem cadastrada ou sem sugestão. */
  embalagens: number | null;
  /** O que a lista propõe comprar, já arredondado. `null` sem sugestão. */
  compraMilesimos: number | null;
  /** Para quantos dias o saldo de agora dá. `null` sem consumo ou sem saldo. */
  diasDeEstoque: number | null;
  /** A conta, escrita. Sempre presente — inclusive para dizer que não há conta. */
  memoria: string;
  /** O que enfraquece o número: história curta, saldo negativo. */
  avisos: string[];
};

const qtd = (milesimos: number, unidade: string) =>
  `${formatarQuantidade(milesimos / 1000)} ${unidade}`;

const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Arredonda PARA CIMA para embalagens inteiras: não se compra meia caixa. */
function arredondarParaEmbalagem(
  falta: number,
  embalagem: EmbalagemDeCompra | null,
  unidade: string,
) {
  if (!embalagem || embalagem.milesimos <= 0) {
    return {
      embalagens: null,
      compra: falta,
      texto: " (sem embalagem de compra cadastrada: quantidade exata)",
    };
  }
  const embalagens = Math.ceil(falta / embalagem.milesimos);
  const compra = embalagens * embalagem.milesimos;
  return {
    embalagens,
    compra,
    texto: ` → ${embalagens} × ${embalagem.nome} = ${qtd(compra, unidade)}`,
  };
}

export function sugerirCompra(dados: DadosParaSugerir): SugestaoDeCompra {
  const un = dados.unidade;
  const avisos: string[] = [];

  const vazia = (
    situacao: SituacaoDaSugestao,
    memoria: string,
  ): SugestaoDeCompra => ({
    situacao,
    base: null,
    consumoDiarioMilesimos: null,
    faltaMilesimos: null,
    embalagens: null,
    compraMilesimos: null,
    diasDeEstoque: null,
    memoria,
    avisos,
  });

  if (dados.saldoMilesimos === null) {
    return vazia(
      "SEM_SALDO",
      "Nunca foi contado nem recebido nesta loja: sem saldo, não dá para dizer quanto falta. Conte antes de comprar.",
    );
  }

  // Saldo negativo é erro de registro, não estoque: a conta trata como zero e
  // diz que tratou.
  const saldo = Math.max(dados.saldoMilesimos, 0);
  if (dados.saldoMilesimos < 0) {
    avisos.push(
      `O saldo no sistema está negativo (${qtd(dados.saldoMilesimos, un)}): a conta usou zero. Vale uma contagem.`,
    );
  }

  const minimo =
    dados.minimoMilesimos !== null && dados.minimoMilesimos > 0
      ? dados.minimoMilesimos
      : null;

  const medido =
    dados.consumidoMilesimos !== null &&
    dados.consumidoMilesimos > 0 &&
    dados.diasMedidos > 0;

  // ---- Sem consumo medido: só o mínimo pode sugerir alguma coisa. ----
  if (!medido) {
    const semHistorico =
      dados.consumidoMilesimos === null
        ? `Sem histórico de consumo nos últimos ${dias(dados.janelaDias)}`
        : `O consumo medido nos últimos ${dias(dados.janelaDias)} não é positivo (sobras de contagem anularam as saídas)`;

    if (minimo !== null && saldo < minimo) {
      const falta = minimo - saldo;
      const arredondado = arredondarParaEmbalagem(falta, dados.embalagem, un);
      return {
        situacao: "COMPRAR",
        base: "MINIMO",
        consumoDiarioMilesimos: null,
        faltaMilesimos: falta,
        embalagens: arredondado.embalagens,
        compraMilesimos: arredondado.compra,
        diasDeEstoque: null,
        memoria: `${semHistorico}. Pelo mínimo cadastrado: ${qtd(minimo, un)} − ${qtd(saldo, un)} em estoque = ${qtd(falta, un)}${arredondado.texto}`,
        avisos,
      };
    }
    return vazia(
      "SEM_HISTORICO",
      `${semHistorico}: o sistema não sugere quantidade.${
        minimo !== null
          ? ` O saldo (${qtd(saldo, un)}) está no mínimo cadastrado (${qtd(minimo, un)}) ou acima dele.`
          : " Também não há mínimo cadastrado."
      }`,
    );
  }

  // ---- Com consumo medido. ----
  // A média é arredondada UMA vez, e todo o resto da conta usa o número
  // arredondado — que é o que a memória mostra.
  const diario = Math.round(dados.consumidoMilesimos! / dados.diasMedidos);
  if (dados.diasMedidos < Math.min(DIAS_PARA_CONFIAR, dados.janelaDias)) {
    avisos.push(
      `A média é de só ${dias(dados.diasMedidos)} de movimento registrado: pode estar longe do consumo normal.`,
    );
  }

  const horizonte = dados.prazoEntregaDias + dados.coberturaDias;
  const previsto = diario * horizonte;
  const diasDeEstoque = diario > 0 ? Math.floor(saldo / diario) : null;

  const contaDoConsumo = `consome ${qtd(diario, un)}/dia × (${dias(dados.prazoEntregaDias)} de entrega + ${dados.coberturaDias} de cobertura)`;

  // O mínimo cadastrado é um piso: se ele pede mais do que o consumo
  // previsto, vale ele — e a memória diz que foi ele.
  const valeOMinimo = minimo !== null && minimo > previsto;
  const alvo = valeOMinimo ? minimo : previsto;
  const falta = alvo - saldo;

  if (falta <= 0) {
    return {
      situacao: "SUFICIENTE",
      base: null,
      consumoDiarioMilesimos: diario,
      faltaMilesimos: null,
      embalagens: null,
      compraMilesimos: null,
      diasDeEstoque,
      memoria: valeOMinimo
        ? `${contaDoConsumo} = ${qtd(previsto, un)}; o mínimo é ${qtd(minimo, un)} e há ${qtd(saldo, un)} em estoque — não falta.`
        : `${contaDoConsumo} = ${qtd(previsto, un)}; há ${qtd(saldo, un)} em estoque — não falta.`,
      avisos,
    };
  }

  const arredondado = arredondarParaEmbalagem(falta, dados.embalagem, un);
  return {
    situacao: "COMPRAR",
    base: valeOMinimo ? "MINIMO" : "CONSUMO",
    consumoDiarioMilesimos: diario,
    faltaMilesimos: falta,
    embalagens: arredondado.embalagens,
    compraMilesimos: arredondado.compra,
    diasDeEstoque,
    memoria: valeOMinimo
      ? `mínimo de ${qtd(minimo, un)} (maior que o consumo previsto: ${contaDoConsumo} = ${qtd(previsto, un)}) − ${qtd(saldo, un)} em estoque = ${qtd(falta, un)}${arredondado.texto}`
      : `${contaDoConsumo} − ${qtd(saldo, un)} em estoque = ${qtd(falta, un)}${arredondado.texto}`,
    avisos,
  };
}

/**
 * Por quantos dias o consumo foi medido.
 *
 * A janela inteira, a não ser que o insumo só tenha movimento há menos tempo
 * que isso nesta loja: dividir três dias de consumo por 28 faria um produto
 * recém-cadastrado parecer nove vezes mais lento do que é.
 */
export function diasMedidos(
  janelaDias: number,
  primeiroMovimento: Date | null,
  agora: Date,
) {
  if (!primeiroMovimento) return janelaDias;
  const desde = Math.ceil(
    (agora.getTime() - primeiroMovimento.getTime()) / 86_400_000,
  );
  return Math.min(janelaDias, Math.max(1, desde));
}

// ---------------------------------------------------------------------------
// A LISTA EM TEXTO
// ---------------------------------------------------------------------------

/**
 * A lista para copiar e colar — no WhatsApp do fornecedor, num e-mail, num
 * papel. Quem cola e envia é a pessoa.
 */
export function listaEmTexto(
  titulo: string,
  itens: { nome: string; quantidade: string; unidade: string; nota?: string }[],
) {
  const linhas = itens.map(
    (i) =>
      `- ${i.nome}: ${i.quantidade} ${i.unidade}${i.nota ? ` (${i.nota})` : ""}`,
  );
  return [titulo, ...linhas].join("\n");
}
