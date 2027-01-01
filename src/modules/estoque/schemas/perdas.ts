import { pontosBase, somar, valorDaQuantidade } from "@/lib/exato";

import {
  ehSaidaReal,
  ROTULO_MOVIMENTO,
  type TipoDeMovimento,
} from "./movimentos";

/**
 * AS PERDAS — registrar em poucos toques, e somar por tudo o que explica.
 *
 * "R$ 800 de perda no mês" só irrita. "R$ 500 por validade, quase tudo
 * mussarela, quase tudo na câmara fria" conserta alguma coisa. Este arquivo
 * é o que transforma a primeira frase na segunda: os motivos que a tela
 * oferece em botões, e o agrupamento por dia, produto, lugar, tipo e motivo.
 *
 * Funções puras, em inteiros (`lib/exato`): uma conta por linha, arredondada
 * uma vez, e os totais são somas de linhas — quem confere na calculadora
 * chega no mesmo centavo.
 */

// ---------------------------------------------------------------------------
// O QUE A TELA OFERECE
// ---------------------------------------------------------------------------

export type TipoDePerda = Extract<
  TipoDeMovimento,
  "PERDA" | "QUEBRA" | "CONSUMO_INTERNO" | "DOACAO"
>;

/** Os quatro tipos, do mais comum para o mais raro. */
export const TIPOS_DE_PERDA: {
  valor: TipoDePerda;
  rotulo: string;
  dica: string;
}[] = [
  { valor: "PERDA", rotulo: "Perda", dica: "Venceu, estragou, queimou" },
  { valor: "QUEBRA", rotulo: "Quebra", dica: "Caiu, derramou, quebrou" },
  {
    valor: "CONSUMO_INTERNO",
    rotulo: "Consumo interno",
    dica: "Refeição da equipe, degustação",
  },
  {
    valor: "DOACAO",
    rotulo: "Cortesia ou doação",
    dica: "Foi dado, não vendido",
  },
];

/**
 * Os motivos, em botões. Escolher é um toque; escrever é o que faz ninguém
 * anotar. "Outro" existe para o que não cabe — e aí a observação é pedida.
 */
export const MOTIVOS_DE_PERDA = [
  "Validade",
  "Estragou",
  "Erro de produção",
  "Erro de montagem",
  "Pedido cancelado",
  "Queda ou acidente",
  "Armazenamento",
  "Desperdício",
  "Outro",
] as const;

export type MotivoDePerda = (typeof MOTIVOS_DE_PERDA)[number];

/**
 * Um motivo como a tela o oferece. Desde janeiro de 2027 a lista é
 * CADASTRÁVEL por organização (`services/motivos-de-perda.ts`); os de cima
 * viraram o padrão de quem ainda não cadastrou nenhum.
 */
export type MotivoOferecido = {
  nome: string;
  /** Escolher este motivo obriga a escrever o que aconteceu. */
  exigeObservacao: boolean;
};

/** Os motivos padrão, no formato da tela. Só "Outro" pede explicação. */
export const MOTIVOS_PADRAO: MotivoOferecido[] = MOTIVOS_DE_PERDA.map(
  (nome) => ({ nome, exigeObservacao: nome === "Outro" }),
);

export const LIMITE_DO_NOME_DO_MOTIVO = 40;

/**
 * Confere o nome de um motivo cadastrado.
 *
 * Dois-pontos é proibido: o movimento grava "Motivo: observação" num campo
 * só, e o resumo separa os dois no primeiro dois-pontos. Um motivo chamado
 * "Erro: cozinha" seria lido como o motivo "Erro".
 */
export function lerNomeDoMotivo(
  texto: string,
): { ok: true; nome: string } | { ok: false; erro: string } {
  const nome = (texto ?? "").trim().replace(/\s+/g, " ");
  if (nome.length < 2) {
    return { ok: false, erro: "Dê um nome ao motivo (ao menos 2 letras)." };
  }
  if (nome.length > LIMITE_DO_NOME_DO_MOTIVO) {
    return {
      ok: false,
      erro: `O nome do motivo passa de ${LIMITE_DO_NOME_DO_MOTIVO} letras.`,
    };
  }
  if (nome.includes(":")) {
    return { ok: false, erro: "O nome do motivo não pode ter dois-pontos." };
  }
  return { ok: true, nome };
}

const LIMITE_DO_MOTIVO = 200;

/**
 * O texto gravado no campo `motivo` do movimento: "Motivo: observação".
 *
 * O campo já existia e é texto livre. Guardar o motivo escolhido ANTES dos
 * dois-pontos mantém tudo num campo só e deixa o resumo agrupar pelo começo.
 */
export function montarMotivo(motivo: string, observacao: string | null) {
  const nota = (observacao ?? "").trim().replace(/\s+/g, " ");
  const texto = nota ? `${motivo}: ${nota}` : motivo;
  return texto.slice(0, LIMITE_DO_MOTIVO);
}

export const SEM_MOTIVO = "Sem motivo";

/**
 * O motivo de um texto gravado — a parte antes dos dois-pontos.
 *
 * Texto antigo, escrito à mão ("câmara fria descongelou"), não tem essa
 * forma: ele vira o próprio motivo, em vez de cair todo em "Outro" e sumir.
 */
export function motivoDoTexto(texto: string | null) {
  const limpo = (texto ?? "").trim();
  if (!limpo) return SEM_MOTIVO;
  const corte = limpo.indexOf(":");
  const cabeca = (corte === -1 ? limpo : limpo.slice(0, corte)).trim();
  return cabeca || SEM_MOTIVO;
}

// ---------------------------------------------------------------------------
// O RESUMO
// ---------------------------------------------------------------------------

export type PerdaParaAgrupar = {
  tipo: TipoDeMovimento;
  /** Negativo quando é o estorno de uma perda — e então abate do total. */
  milesimos: number;
  custoExato: number;
  motivo: string | null;
  insumoId: string;
  insumo: string;
  /** A sigla em que o produto é medido: "kg", "un". */
  unidade: string;
  local: string;
  /** O dia de operação em que aconteceu, "AAAA-MM-DD", no fuso da loja. */
  dia: string;
};

export type GrupoDePerdas = {
  chave: string;
  rotulo: string;
  centavos: number;
  /** Quantos registros. */
  registros: number;
  /** Parte do total, em pontos-base. `null` quando o total é zero. */
  participacaoBps: number | null;
};

export type GrupoPorProduto = GrupoDePerdas & {
  milesimos: number;
  unidade: string;
};

export type ResumoDePerdasDoPeriodo = {
  totalCentavos: number;
  registros: number;
  /** Registros de insumo sem custo: perda real que não aparece em R$. */
  semCusto: number;
  porDia: GrupoDePerdas[];
  porProduto: GrupoPorProduto[];
  porLugar: GrupoDePerdas[];
  porTipo: GrupoDePerdas[];
  porMotivo: GrupoDePerdas[];
};

/**
 * Soma as perdas por cinco cortes.
 *
 * Só as saídas REAIS entram (perda, quebra, consumo interno, doação).
 * Transferência e produção não são perda; ajuste de contagem tem tela
 * própria. O estorno de uma perda chega com quantidade negativa e abate.
 *
 * Os grupos saem do maior valor para o menor — menos "por dia", que sai na
 * ordem do calendário, porque ali a pergunta é "quando", não "quanto".
 */
export function agruparPerdas(
  perdas: PerdaParaAgrupar[],
): ResumoDePerdasDoPeriodo {
  const reais = perdas
    .filter((p) => ehSaidaReal(p.tipo))
    .map((p) => ({
      ...p,
      centavos: valorDaQuantidade(p.milesimos, p.custoExato),
    }));

  const totalCentavos = somar(reais.map((p) => p.centavos));

  type Linha = (typeof reais)[number];
  const agrupar = (
    chaveDe: (p: Linha) => string,
    rotuloDe: (p: Linha) => string,
  ) => {
    const mapa = new Map<
      string,
      {
        rotulo: string;
        centavos: number;
        registros: number;
        milesimos: number;
        unidade: string;
      }
    >();
    for (const p of reais) {
      const chave = chaveDe(p);
      const grupo = mapa.get(chave) ?? {
        rotulo: rotuloDe(p),
        centavos: 0,
        registros: 0,
        milesimos: 0,
        unidade: p.unidade,
      };
      grupo.centavos += p.centavos;
      grupo.milesimos += p.milesimos;
      // O estorno desfaz um registro; não é uma perda a mais.
      grupo.registros += p.milesimos < 0 ? -1 : 1;
      mapa.set(chave, grupo);
    }
    return (
      [...mapa.entries()]
        .map(([chave, g]) => ({
          chave,
          ...g,
          participacaoBps: pontosBase(g.centavos, totalCentavos),
        }))
        // Um grupo inteiro estornado não tem o que mostrar.
        .filter((g) => g.registros > 0 || g.centavos !== 0 || g.milesimos !== 0)
        .sort(
          (a, b) =>
            b.centavos - a.centavos ||
            a.rotulo.localeCompare(b.rotulo, "pt-BR"),
        )
    );
  };

  const semUnidade = (g: GrupoPorProduto): GrupoDePerdas => ({
    chave: g.chave,
    rotulo: g.rotulo,
    centavos: g.centavos,
    registros: g.registros,
    participacaoBps: g.participacaoBps,
  });

  return {
    totalCentavos,
    registros: somar(reais.map((p) => (p.milesimos < 0 ? -1 : 1))),
    semCusto: reais.filter((p) => p.custoExato === 0 && p.milesimos > 0).length,
    porDia: agrupar(
      (p) => p.dia,
      (p) => p.dia,
    )
      .map(semUnidade)
      .sort((a, b) => a.chave.localeCompare(b.chave)),
    porProduto: agrupar(
      (p) => p.insumoId,
      (p) => p.insumo,
    ),
    porLugar: agrupar(
      (p) => p.local,
      (p) => p.local,
    ).map(semUnidade),
    porTipo: agrupar(
      (p) => p.tipo,
      (p) => ROTULO_MOVIMENTO[p.tipo],
    ).map(semUnidade),
    porMotivo: agrupar(
      (p) => motivoDoTexto(p.motivo).toLocaleLowerCase("pt-BR"),
      (p) => motivoDoTexto(p.motivo),
    ).map(semUnidade),
  };
}
