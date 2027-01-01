import { db } from "@/server/db";

import {
  consolidarIndicadores,
  type IndicadorDeCmv,
  type TipoDeCmv,
} from "./apuracao";
import {
  apurarPeriodo,
  carregarBaseDoCmv,
  configuracaoDoCmv,
  type ApuracaoDoPeriodo,
  type ConfiguracaoDoCmv,
  type Escopo,
} from "./consulta";
import { diagnosticarCmv, type Diagnostico } from "./diagnostico";
import {
  andamentoDoPeriodo,
  anoAte,
  mesAnterior,
  mesDe,
  periodoEntre,
  semanaDoDia,
  ultimasSemanas,
  type Periodo,
} from "./periodo";

/**
 * O PAINEL DO CMV — o que o Estoque e o Financeiro mostram.
 *
 * Uma leitura do banco alimenta todos os recortes: a semana em andamento, a
 * última fechada, as doze do gráfico, o mês e o ano. Ler uma vez e recortar
 * na memória é o que faz os números de uma mesma tela conversarem entre si —
 * a semana do gráfico e a semana do cartão são a MESMA apuração.
 *
 * SEMANA FECHADA VALE PELA FOTOGRAFIA. Se alguém aprovou o fechamento, o
 * número mostrado é o daquele dia. O que o recálculo de hoje daria aparece ao
 * lado, como diferença — nunca no lugar.
 */

export type SituacaoDoFechamento =
  "EM_ANDAMENTO" | "ABERTA" | "FECHADA" | "REABERTA";

export type PeriodoDoPainel = ApuracaoDoPeriodo & {
  fechamento: {
    situacao: SituacaoDoFechamento;
    id: string | null;
    versao: number | null;
    fechadoEm: string | null;
    /** O CMV recalculado hoje, quando difere do que foi fechado. */
    recalculadoCentavos: number | null;
  };
};

export type PontoDoHistorico = {
  primeiroDia: string;
  rotulo: string;
  tipo: TipoDeCmv;
  situacao: SituacaoDoFechamento;
  cmv: number | null;
  receita: number | null;
  percentualBps: number | null;
  teoricoBps: number | null;
};

export type PainelDeCmv = {
  configuracao: ConfiguracaoDoCmv;
  agora: string;
  semanaAtual: PeriodoDoPainel;
  semanaAnterior: PeriodoDoPainel;
  mesAtual: PeriodoDoPainel;
  mesAnterior: PeriodoDoPainel;
  ano: PeriodoDoPainel;
  /** As últimas 12 semanas, da mais antiga para a mais nova. */
  historico: PontoDoHistorico[];
  /**
   * As 12 semanas somadas valor a valor — nunca a média dos percentuais.
   */
  consolidado12Semanas: IndicadorDeCmv;
  /** Por que a última semana completa mudou em relação à anterior a ela. */
  diagnosticoDaSemana: Diagnostico;
  diagnosticoDoMes: Diagnostico;
  saiposAte: string | null;
};

type Fechamento = {
  id: string;
  tipo: string;
  inicio: Date;
  status: "FECHADO" | "REABERTO";
  versao: number;
  fechadoEm: Date;
  apuracao: unknown;
};

function comFechamento(
  vivo: ApuracaoDoPeriodo,
  periodo: Periodo,
  fechamentos: Fechamento[],
  agora: Date,
): PeriodoDoPainel {
  const f = fechamentos.find(
    (x) =>
      x.tipo === periodo.tipo &&
      x.inicio.getTime() === periodo.inicio.getTime(),
  );
  const andamento = andamentoDoPeriodo(periodo, agora);

  if (f?.status === "FECHADO") {
    const foto = f.apuracao as ApuracaoDoPeriodo;
    return {
      ...foto,
      fechamento: {
        situacao: "FECHADA",
        id: f.id,
        versao: f.versao,
        fechadoEm: f.fechadoEm.toISOString(),
        recalculadoCentavos:
          vivo.apuracao.cmv !== foto.apuracao.cmv ? vivo.apuracao.cmv : null,
      },
    };
  }
  return {
    ...vivo,
    fechamento: {
      situacao: f
        ? "REABERTA"
        : andamento === "ENCERRADO"
          ? "ABERTA"
          : "EM_ANDAMENTO",
      id: f?.id ?? null,
      versao: f?.versao ?? null,
      fechadoEm: null,
      recalculadoCentavos: null,
    },
  };
}

export async function painelDoCmv(
  escopo: Escopo,
  agora: Date = new Date(),
): Promise<PainelDeCmv> {
  const configuracao = await configuracaoDoCmv(escopo.unidadeId);
  const cal = configuracao.calendario;

  const semanas = ultimasSemanas(agora, cal, 13);
  const mes = mesDe(agora, cal);
  const mesPassado = mesAnterior(mes, cal);
  const ano = anoAte(agora, cal);

  const maisAntigo = [semanas[0], mesPassado, ano].reduce((a, b) =>
    a.inicio <= b.inicio ? a : b,
  );
  const maisNovo = [semanas[12], mes].reduce((a, b) =>
    a.fim >= b.fim ? a : b,
  );

  const [base, fechamentos] = await Promise.all([
    carregarBaseDoCmv(escopo, maisAntigo, maisNovo, configuracao),
    db.fechamentoDeCmv.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        inicio: { gte: maisAntigo.inicio },
      },
      select: {
        id: true,
        tipo: true,
        inicio: true,
        status: true,
        versao: true,
        fechadoEm: true,
        apuracao: true,
      },
    }),
  ]);

  const montar = (p: Periodo) =>
    comFechamento(apurarPeriodo(base, p), p, fechamentos, agora);

  const daSemana = semanas.map(montar);
  const semanaAtual = daSemana[12];
  const semanaAnterior = daSemana[11];
  const historico = daSemana.slice(1);

  const mesAtual = montar(mes);
  const doMesAnterior = montar(mesPassado);

  return {
    configuracao,
    agora: agora.toISOString(),
    semanaAtual,
    semanaAnterior,
    mesAtual,
    mesAnterior: doMesAnterior,
    ano: montar(ano),
    historico: historico.map((s) => ({
      primeiroDia: s.periodo.primeiroDia,
      rotulo: s.periodo.rotulo,
      tipo: s.apuracao.tipo,
      situacao: s.fechamento.situacao,
      cmv: s.apuracao.cmv,
      receita: s.receita.centavos,
      percentualBps: s.indicador.percentualBps,
      teoricoBps: s.teorico.percentualBps,
    })),
    consolidado12Semanas: consolidarIndicadores(
      historico
        // A semana em andamento fica de fora: três dias de compra contra três
        // dias de venda distorceriam o conjunto.
        .filter((s) => s.fechamento.situacao !== "EM_ANDAMENTO")
        // Semana sem nenhum dado (antes de o sistema existir) não derruba o
        // conjunto: ela não faz parte da operação medida.
        .filter((s) => s.apuracao.cmv !== null || s.receita.centavos !== null)
        .map((s) => ({ cmv: s.apuracao.cmv, receita: s.receita.centavos })),
      configuracao.regras.metaBps,
    ),
    diagnosticoDaSemana: diagnosticarCmv(semanaAnterior, daSemana[10], {
      vendasSincronizadasAte: base.saiposAte?.toISOString() ?? null,
    }),
    diagnosticoDoMes: diagnosticarCmv(mesAtual, doMesAnterior, {
      vendasSincronizadasAte: base.saiposAte?.toISOString() ?? null,
    }),
    saiposAte: base.saiposAte?.toISOString() ?? null,
  };
}

/** Um período qualquer: a semana de um dia, ou um intervalo escolhido. */
export async function cmvDoPeriodo(
  escopo: Escopo,
  recorte:
    | { tipo: "SEMANA"; dia: string }
    | { tipo: "PERSONALIZADO"; de: string; ate: string },
  agora: Date = new Date(),
): Promise<{
  atual: PeriodoDoPainel;
  anterior: PeriodoDoPainel | null;
  diagnostico: Diagnostico;
  configuracao: ConfiguracaoDoCmv;
}> {
  const configuracao = await configuracaoDoCmv(escopo.unidadeId);
  const cal = configuracao.calendario;
  const periodo =
    recorte.tipo === "SEMANA"
      ? semanaDoDia(recorte.dia, cal)
      : periodoEntre(recorte.de, recorte.ate, cal);
  const anterior =
    recorte.tipo === "SEMANA"
      ? semanaDoDia(
          new Date(
            new Date(`${periodo.primeiroDia}T12:00:00Z`).getTime() - 86_400_000,
          )
            .toISOString()
            .slice(0, 10),
          cal,
        )
      : null;

  const [base, fechamentos] = await Promise.all([
    carregarBaseDoCmv(escopo, anterior ?? periodo, periodo, configuracao),
    db.fechamentoDeCmv.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        inicio: { gte: (anterior ?? periodo).inicio, lte: periodo.inicio },
      },
      select: {
        id: true,
        tipo: true,
        inicio: true,
        status: true,
        versao: true,
        fechadoEm: true,
        apuracao: true,
      },
    }),
  ]);

  const atual = comFechamento(
    apurarPeriodo(base, periodo),
    periodo,
    fechamentos,
    agora,
  );
  const antes = anterior
    ? comFechamento(apurarPeriodo(base, anterior), anterior, fechamentos, agora)
    : null;

  return {
    atual,
    anterior: antes,
    diagnostico: diagnosticarCmv(atual, antes, {
      vendasSincronizadasAte: base.saiposAte?.toISOString() ?? null,
    }),
    configuracao,
  };
}
