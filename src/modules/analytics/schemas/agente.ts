import { z } from "zod";

import { campoUnidade } from "@/server/agente/ferramenta";
import { cabecalho, dinheiro, horarioDeBrasilia } from "@/server/agente/saida";

import { variacao } from "./pulso";

/**
 * O QUE O ANALYTICS ENTREGA AO AGENTE — entradas conferidas e saídas enxutas.
 *
 * Cada função daqui recebe o que o serviço da tela já calculou e devolve
 * SOMENTE os campos combinados no desenho (§10). O objeto do serviço nunca sai
 * inteiro: ele traz, por exemplo, o nome de quem informou o fechamento.
 *
 * Tudo aqui é função pura. Quem fala com o banco é `../agente.ts`.
 */

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export const entradaDeVendas = z
  .object({
    de: z
      .string()
      .regex(DIA, "use o formato AAAA-MM-DD")
      .describe("Primeiro dia do período, no formato AAAA-MM-DD."),
    ate: z
      .string()
      .regex(DIA, "use o formato AAAA-MM-DD")
      .describe(
        "Último dia do período, no formato AAAA-MM-DD. No máximo 366 dias depois de `de`.",
      ),
    unidade: campoUnidade,
  })
  .strict();

export const entradaDoMovimento = z.object({ unidade: campoUnidade }).strict();

/** Acima disso, o detalhe sai por mês: um ano dia a dia não cabe na resposta. */
export const LIMITE_DE_DIAS = 62;

type Grupo = {
  nome: string;
  quantidade: number;
  canceladas: number;
  centavos: number;
};

type Vinculo = {
  cursor: string | null;
  coberturaDesde: string | null;
};

/** Só o que estas saídas leem de `consultarVendas`. */
export type VendasLidas = {
  dias: {
    data: string;
    quantidade: number;
    canceladas: number;
    centavos: number;
  }[];
  quantidade: number;
  canceladas: number;
  centavos: number;
  origens: Grupo[];
  modalidades: Grupo[];
  semDetalhamento: number;
  vinculos: Vinculo[];
  incompleto: boolean;
};

/** Só o que estas saídas leem de `consultarPulso`. */
export type PulsoLido = {
  anteriorAte: string;
  anteriorCentavos: number;
  anteriorQuantidade: number;
  horas: { hora: number; centavos: number; quantidade: number }[];
  ultimaVendaEm: Date | null;
};

/**
 * Até quando a Saipos foi lida: o ponto MAIS ATRASADO entre as unidades da
 * consulta. Sem leitura em alguma delas, não há o que afirmar.
 */
export function saiposLidaAte(vinculos: Vinculo[]): string | null {
  if (vinculos.length === 0) return null;
  const cursores: string[] = [];
  for (const vinculo of vinculos) {
    if (!vinculo.cursor) return null;
    cursores.push(vinculo.cursor);
  }
  return cursores.sort()[0].replace("T", " ").slice(0, 16);
}

const grupo = (g: Grupo) => ({
  nome: g.nome,
  vendas: g.quantidade,
  canceladas: g.canceladas,
  ...dinheiro(g.centavos),
});

function porMes(dias: VendasLidas["dias"]) {
  const meses = new Map<
    string,
    { mes: string; vendas: number; canceladas: number; centavos: number }
  >();
  for (const dia of dias) {
    const mes = dia.data.slice(0, 7);
    const soma = meses.get(mes) ?? {
      mes,
      vendas: 0,
      canceladas: 0,
      centavos: 0,
    };
    soma.vendas += dia.quantidade;
    soma.canceladas += dia.canceladas;
    soma.centavos += dia.centavos;
    meses.set(mes, soma);
  }
  return [...meses.values()].map((m) => ({
    mes: m.mes,
    vendas: m.vendas,
    canceladas: m.canceladas,
    ...dinheiro(m.centavos),
  }));
}

export function saidaDeVendas(d: {
  dados: VendasLidas;
  de: string;
  ate: string;
  unidade: string;
  agora: Date;
}) {
  const { dados } = d;
  const porDia = dados.dias.length <= LIMITE_DE_DIAS;
  return {
    ...cabecalho(d.unidade, "Saipos", d.agora),
    periodo: { de: d.de, ate: d.ate },
    incompleto: dados.incompleto,
    ...(dados.incompleto
      ? {
          aviso:
            "A Saipos ainda não entregou este período inteiro nesta consulta: os números podem estar faltando.",
        }
      : {}),
    saiposLidaAte: saiposLidaAte(dados.vinculos),
    total: {
      vendas: dados.quantidade,
      canceladas: dados.canceladas,
      ...dinheiro(dados.centavos),
    },
    // Calculado aqui, nunca pelo modelo. Sem venda, não existe ticket.
    ticketMedio:
      dados.quantidade > 0
        ? dinheiro(Math.round(dados.centavos / dados.quantidade))
        : null,
    detalhePor: porDia ? ("dia" as const) : ("mes" as const),
    detalhe: porDia
      ? dados.dias.map((dia) => ({
          dia: dia.data,
          vendas: dia.quantidade,
          canceladas: dia.canceladas,
          ...dinheiro(dia.centavos),
        }))
      : porMes(dados.dias),
    canais: dados.origens.map(grupo),
    modalidades: dados.modalidades.map(grupo),
    vendasSemDetalheDeCanal: dados.semDetalhamento,
  };
}

export function saidaDoMovimento(d: {
  pulso: PulsoLido;
  vendas: VendasLidas;
  hoje: string;
  unidade: string;
  agora: Date;
}) {
  const centavos = d.pulso.horas.reduce((soma, h) => soma + h.centavos, 0);
  const vendas = d.pulso.horas.reduce((soma, h) => soma + h.quantidade, 0);
  // Só compara quando a Saipos cobre o mesmo dia da semana passada em todas
  // as unidades da consulta. Sem isso, "subiu 100%" seria invenção.
  const comparavel =
    d.vendas.vinculos.length > 0 &&
    d.vendas.vinculos.every(
      (v) => !!v.coberturaDesde && v.coberturaDesde <= d.pulso.anteriorAte,
    );
  const percentual = comparavel
    ? variacao(centavos, d.pulso.anteriorCentavos)
    : null;
  return {
    ...cabecalho(d.unidade, "Saipos", d.agora),
    dia: d.hoje,
    emAndamento: true,
    aviso:
      "O dia ainda está em andamento: a Saipos pode não ter entregado as últimas vendas.",
    saiposLidaAte: saiposLidaAte(d.vendas.vinculos),
    ultimaVendaRecebida: d.pulso.ultimaVendaEm
      ? horarioDeBrasilia(d.pulso.ultimaVendaEm)
      : null,
    total: {
      vendas,
      canceladas: d.vendas.canceladas,
      ...dinheiro(centavos),
    },
    porHora: d.pulso.horas
      .filter((h) => h.quantidade > 0)
      .map((h) => ({
        hora: `${String(h.hora).padStart(2, "0")}h`,
        vendas: h.quantidade,
        ...dinheiro(h.centavos),
      })),
    semanaPassadaAteOMesmoHorario: {
      dia: d.pulso.anteriorAte,
      vendas: d.pulso.anteriorQuantidade,
      ...dinheiro(d.pulso.anteriorCentavos),
    },
    comparacao: comparavel
      ? {
          diferenca: dinheiro(centavos - d.pulso.anteriorCentavos),
          percentual:
            percentual === null ? null : Math.round(percentual * 10) / 10,
        }
      : null,
    ...(comparavel
      ? {}
      : {
          avisoDaComparacao:
            "Sem comparação: a Saipos não cobre o mesmo dia da semana passada.",
        }),
  };
}
