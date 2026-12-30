import { z } from "zod";

import { campoUnidade } from "@/server/agente/ferramenta";
import { cabecalho, dinheiro, horarioDeBrasilia } from "@/server/agente/saida";

import {
  codigoCaixa,
  formasCaixa,
  modalidadesCaixa,
  tiposLancamento,
  type DetalheCaixa,
  type FormaCaixa,
  type HistoricoCaixas,
} from "../caixa-types";
import type { StatusPedido } from "../pedido-types";
import { ROTULO_PEDIDO } from "./pedido";

/**
 * O QUE O PDV ENTREGA AO AGENTE — entradas conferidas e saídas enxutas.
 *
 * Cada função daqui recebe o que o serviço da tela já calculou e devolve
 * SOMENTE os campos combinados no desenho (§10). Nome de funcionário não sai
 * em lugar nenhum: nem o operador do caixa, nem quem fez cada lançamento.
 *
 * Tudo aqui é função pura. Quem fala com o banco é `../agente.ts`.
 */

export const entradaSoUnidade = z.object({ unidade: campoUnidade }).strict();

export const entradaDoCaixa = z
  .object({
    caixa: z
      .uuid(
        "use o identificador completo do caixa, como veio em caixas_recentes",
      )
      .describe(
        "Identificador do caixa: o campo `caixa` devolvido por caixas_recentes.",
      ),
    unidade: campoUnidade,
  })
  .strict();

/** O caixa de um dia cheio tem centenas de lançamentos; a lista tem teto. */
export const LIMITE_DE_LANCAMENTOS = 50;
const LIMITE_DA_DESCRICAO = 100;

/** Só o que esta saída lê de `consultarResumoOperacao`. */
export type ResumoLido = {
  hoje: string;
  de: string;
  faturamentoHoje: number;
  faturamentoSemana: number;
  vendasHoje: number;
  vendasSemana: number;
  etapas: { status: string; quantidade: number }[];
  aoVivo: number;
  recentes: { numero: number; status: string; minutos: number }[];
};

const etapa = (status: string) =>
  ROTULO_PEDIDO[status as StatusPedido] ?? status;

export function saidaDosPedidos(d: {
  resumo: ResumoLido;
  unidade: string;
  agora: Date;
}) {
  const { resumo } = d;
  return {
    ...cabecalho(d.unidade, "PDV do Tetteo", d.agora),
    pedidosEmAndamento: resumo.aoVivo,
    porEtapa: resumo.etapas.map((e) => ({
      etapa: etapa(e.status),
      pedidos: e.quantidade,
    })),
    maisAntigosEmAberto: resumo.recentes.map((p) => ({
      numero: p.numero,
      etapa: etapa(p.status),
      minutos: p.minutos,
    })),
    hoje: {
      dia: resumo.hoje,
      vendas: resumo.vendasHoje,
      ...dinheiro(resumo.faturamentoHoje),
    },
    ultimosSeteDias: {
      de: resumo.de,
      ate: resumo.hoje,
      vendas: resumo.vendasSemana,
      ...dinheiro(resumo.faturamentoSemana),
    },
  };
}

const situacao = (fechadoEm: string | null) =>
  fechadoEm ? ("fechado" as const) : ("aberto" as const);

export function saidaDosCaixas(d: {
  historico: HistoricoCaixas;
  unidade: string;
  agora: Date;
}) {
  return {
    ...cabecalho(d.unidade, "PDV do Tetteo", d.agora),
    caixasNaUnidade: d.historico.total,
    caixas: d.historico.itens.map((c) => ({
      caixa: c.id,
      codigo: codigoCaixa(c.id),
      situacao: situacao(c.fechadoEm),
      abertoEm: horarioDeBrasilia(c.abertoEm),
      fechadoEm: c.fechadoEm ? horarioDeBrasilia(c.fechadoEm) : null,
      saldoInicial: dinheiro(c.saldoInicialCentavos),
      valorContado:
        c.valorContadoCentavos === null
          ? null
          : dinheiro(c.valorContadoCentavos),
    })),
  };
}

/**
 * Os lançamentos que cabem na resposta. O que não é venda (abertura, sangria,
 * suprimento, estorno) entra primeiro: é o que se confere num caixa. As vendas
 * mais recentes completam a lista até o teto.
 */
function escolherLancamentos(lancamentos: DetalheCaixa["lancamentos"]) {
  const recentesPrimeiro = [...lancamentos].sort((a, b) =>
    b.data.localeCompare(a.data),
  );
  const escolhidos = [
    ...recentesPrimeiro.filter((l) => l.tipo !== "VENDA"),
    ...recentesPrimeiro.filter((l) => l.tipo === "VENDA"),
  ].slice(0, LIMITE_DE_LANCAMENTOS);
  return escolhidos.sort((a, b) => b.data.localeCompare(a.data));
}

function descricao(texto: string) {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > LIMITE_DA_DESCRICAO
    ? `${limpo.slice(0, LIMITE_DA_DESCRICAO)}…`
    : limpo;
}

export function saidaDoCaixa(d: {
  caixa: DetalheCaixa;
  unidade: string;
  agora: Date;
}) {
  const c = d.caixa;
  const escolhidos = escolherLancamentos(c.lancamentos);
  const omitidos = c.lancamentos.length - escolhidos.length;
  return {
    ...cabecalho(d.unidade, "PDV do Tetteo", d.agora),
    caixa: c.id,
    codigo: codigoCaixa(c.id),
    situacao: situacao(c.fechadoEm),
    abertoEm: horarioDeBrasilia(c.abertoEm),
    fechadoEm: c.fechadoEm ? horarioDeBrasilia(c.fechadoEm) : null,
    saldoInicial: dinheiro(c.saldoInicialCentavos),
    totalVendido: dinheiro(c.resumo.totalCentavos),
    porFormaDePagamento: (Object.keys(formasCaixa) as FormaCaixa[]).map(
      (forma) => ({
        forma: formasCaixa[forma],
        ...dinheiro(c.resumo.pagamentos[forma]),
      }),
    ),
    porModalidade: c.modalidades.map((m) => ({
      modalidade: modalidadesCaixa[m.modalidade] ?? m.modalidade,
      ...dinheiro(m.totais.totalCentavos),
    })),
    suprimentos: dinheiro(c.suprimentosCentavos),
    sangrias: dinheiro(c.sangriasCentavos),
    // Esperado, contado e diferença falam do DINHEIRO EM ESPÉCIE na gaveta.
    dinheiroEsperado: dinheiro(c.saldoEsperadoCentavos),
    dinheiroContado:
      c.valorContadoCentavos === null ? null : dinheiro(c.valorContadoCentavos),
    // A diferença vem pronta do serviço da tela (contado − esperado).
    diferenca:
      c.diferencaCentavos === null ? null : dinheiro(c.diferencaCentavos),
    lancamentos: escolhidos.map((l) => ({
      horario: horarioDeBrasilia(l.data),
      tipo: tiposLancamento[l.tipo],
      forma: formasCaixa[l.forma],
      ...dinheiro(l.valorCentavos),
      descricao: descricao(l.descricao),
    })),
    lancamentosNoCaixa: c.lancamentos.length,
    ...(omitidos > 0
      ? {
          avisoDosLancamentos: `A lista traz ${escolhidos.length} de ${c.lancamentos.length} lançamentos: aberturas, sangrias, suprimentos e estornos primeiro, depois as vendas mais recentes. Os totais incluem todos.`,
        }
      : {}),
  };
}
