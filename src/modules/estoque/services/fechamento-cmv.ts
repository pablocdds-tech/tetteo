import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import {
  andamentoDoPeriodo,
  apurarCmvDoPeriodo,
  cmvDoPeriodo,
  configuracaoDoCmv,
  painelDoCmv,
  periodoEntre,
  semanaDoDia,
  somarDias,
  type ApuracaoDoPeriodo,
  type Periodo,
} from "@/server/cmv";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import { exigirUnidade } from "./contagens";

/**
 * O CMV VISTO DO ESTOQUE, E O FECHAMENTO DA SEMANA.
 *
 * O cálculo não mora aqui — mora em `server/cmv`, e o Financeiro lê o mesmo.
 * Este arquivo confere a permissão do Estoque (`estoque.custos`) e é o DONO
 * das duas coisas que só o Estoque grava: a configuração e o fechamento.
 *
 * FECHAR é tirar a fotografia do número. Depois de fechada, a semana mostra
 * o que foi aprovado naquele dia; uma nota lançada com dez dias de atraso não
 * muda o passado calada — aparece como diferença, e só entra se alguém
 * REABRIR, com motivo e com o número antigo guardado.
 */

function exigirCustos(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.custos")) {
    throw new SemPermissao("ver os custos e o CMV");
  }
  const unidade = exigirUnidade(contexto);
  return { organizacaoId: contexto.organizacao.id, unidadeId: unidade.id };
}

export async function painelDeCmvDoEstoque(contexto: ContextoSessao) {
  return painelDoCmv(exigirCustos(contexto));
}

export async function cmvDeUmPeriodo(
  contexto: ContextoSessao,
  recorte: Parameters<typeof cmvDoPeriodo>[1],
) {
  return cmvDoPeriodo(exigirCustos(contexto), recorte);
}

// ---------------------------------------------------------------------------
// A LISTA DE CONFERÊNCIA DA SEMANA
// ---------------------------------------------------------------------------

export type PassoDoFechamento = {
  chave:
    | "VENDAS"
    | "COMPRAS"
    | "NOTAS_PENDENTES"
    | "PRODUCOES"
    | "PERDAS"
    | "CONTAGENS"
    | "DIVERGENCIAS"
    | "CUSTOS"
    | "CONTINUIDADE"
    | "APURACAO";
  titulo: string;
  /** OK: nada a fazer. ATENCAO: dá para fechar, olhe antes. PENDENTE: trava. */
  situacao: "OK" | "ATENCAO" | "PENDENTE";
  detalhe: string;
  acao: { rotulo: string; rota: string } | null;
};

export type SituacaoDaSemana =
  | "EM_ANDAMENTO"
  | "AGUARDANDO_CONFERENCIA"
  | "DADOS_INCOMPLETOS"
  | "PRONTA"
  | "FECHADA"
  | "REABERTA";

export type FechamentoDaSemana = {
  periodo: ApuracaoDoPeriodo["periodo"];
  situacao: SituacaoDaSemana;
  passos: PassoDoFechamento[];
  apuracao: ApuracaoDoPeriodo;
  fechamento: {
    id: string;
    versao: number;
    status: "FECHADO" | "REABERTO";
    fechadoEm: string;
    fechadoPor: string | null;
    motivoReabertura: string | null;
  } | null;
  revisoes: {
    versao: number;
    acao: string;
    motivo: string | null;
    quem: string | null;
    quando: string;
    cmv: number | null;
    percentualBps: number | null;
  }[];
};

const moeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const plural = (n: number, um: string, varios: string) =>
  n === 1 ? um : varios;

async function periodoDaSemana(unidadeId: string, dia: string) {
  const configuracao = await configuracaoDoCmv(unidadeId);
  return { periodo: semanaDoDia(dia, configuracao.calendario), configuracao };
}

/**
 * O que falta para fechar a semana — e onde resolver cada coisa.
 */
export async function fechamentoDaSemana(
  contexto: ContextoSessao,
  dia: string,
  agora: Date = new Date(),
): Promise<FechamentoDaSemana> {
  const escopo = exigirCustos(contexto);
  const { periodo, configuracao } = await periodoDaSemana(
    escopo.unidadeId,
    dia,
  );
  const cal = configuracao.calendario;

  const [
    apuracaoViva,
    registro,
    notasEmRascunho,
    contagensPendentes,
    producoes,
    semCusto,
    fechamentoAnterior,
  ] = await Promise.all([
    apurarCmvDoPeriodo(escopo, periodo),
    db.fechamentoDeCmv.findUnique({
      where: {
        unidadeId_tipo_inicio: {
          unidadeId: escopo.unidadeId,
          tipo: "SEMANA",
          inicio: periodo.inicio,
        },
      },
      include: { revisoes: { orderBy: { criadoEm: "asc" } } },
    }),
    db.notaEntrada.count({
      where: {
        unidadeId: escopo.unidadeId,
        status: "RASCUNHO",
        recebidaEm: {
          gte: new Date(periodo.inicio.getTime() - 86_400_000),
          lt: periodo.fim,
        },
      },
    }),
    db.contagem.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        status: { in: ["ABERTA", "ENVIADA", "RECONTAGEM"] },
        canceladaEm: null,
        referencia: {
          gte: new Date(periodo.inicio.getTime() - 86_400_000),
          lte: new Date(periodo.fim.getTime() + 86_400_000),
        },
      },
      select: { status: true },
    }),
    db.producao.count({
      where: {
        unidadeId: escopo.unidadeId,
        status: "REGISTRADA",
        ocorridaEm: { gte: periodo.inicio, lt: periodo.fim },
      },
    }),
    db.insumo.count({
      where: {
        organizacaoId: escopo.organizacaoId,
        excluidoEm: null,
        ativo: true,
        custoMedio: 0,
        posicoes: {
          some: { unidadeId: escopo.unidadeId, quantidade: { not: 0 } },
        },
      },
    }),
    db.fechamentoDeCmv.findUnique({
      where: {
        unidadeId_tipo_inicio: {
          unidadeId: escopo.unidadeId,
          tipo: "SEMANA",
          inicio: semanaDoDia(somarDias(periodo.primeiroDia, -1), cal).inicio,
        },
      },
      select: { status: true, apuracao: true },
    }),
  ]);

  const fechada = registro?.status === "FECHADO";
  const apuracao = fechada
    ? (registro.apuracao as unknown as ApuracaoDoPeriodo)
    : apuracaoViva;
  const a = apuracao.apuracao;
  const andamento = andamentoDoPeriodo(periodo, agora);

  const aguardando = contagensPendentes.filter(
    (c) => c.status === "ENVIADA" || c.status === "RECONTAGEM",
  ).length;
  const abertas = contagensPendentes.filter(
    (c) => c.status === "ABERTA",
  ).length;
  const perdas = a.saidas.perdas + a.saidas.quebras;

  const passos: PassoDoFechamento[] = [
    {
      chave: "VENDAS",
      titulo: "Vendas do período",
      situacao: apuracao.receita.centavos === null ? "PENDENTE" : "OK",
      detalhe:
        apuracao.receita.centavos === null
          ? "Nenhuma venda registrada nesta semana. Sem receita, o CMV sai em reais, mas não em percentual."
          : `${apuracao.receita.vendas} ${plural(apuracao.receita.vendas, "venda", "vendas")}, ${moeda(apuracao.receita.centavos)} de receita${apuracao.receita.canceladas > 0 ? `; ${apuracao.receita.canceladas} ${plural(apuracao.receita.canceladas, "cancelada ficou", "canceladas ficaram")} de fora` : ""}.`,
      acao: null,
    },
    {
      chave: "COMPRAS",
      titulo: "Compras recebidas",
      situacao: apuracao.notas.length === 0 ? "ATENCAO" : "OK",
      detalhe:
        apuracao.notas.length === 0
          ? "Nenhuma nota de entrada com chegada nesta semana. Se houve compra, ela ainda não foi lançada."
          : `${apuracao.notas.length} ${plural(apuracao.notas.length, "nota lançada", "notas lançadas")}, ${moeda(apuracao.notas.reduce((s, n) => s + n.centavos, 0))}.`,
      acao: { rotulo: "Ver entradas", rota: "/estoque/entradas" },
    },
    {
      chave: "NOTAS_PENDENTES",
      titulo: "Notas aguardando lançamento",
      situacao: notasEmRascunho > 0 ? "PENDENTE" : "OK",
      detalhe:
        notasEmRascunho > 0
          ? `${notasEmRascunho} ${plural(notasEmRascunho, "nota está", "notas estão")} em rascunho. Enquanto não ${plural(notasEmRascunho, "for lançada", "forem lançadas")}, a compra fica fora do CMV.`
          : "Nenhuma nota em rascunho no período.",
      acao:
        notasEmRascunho > 0
          ? { rotulo: "Lançar notas", rota: "/estoque/entradas" }
          : null,
    },
    {
      chave: "PRODUCOES",
      titulo: "Produções",
      situacao: Math.abs(a.transformacaoLiquida) > 0 ? "ATENCAO" : "OK",
      detalhe:
        Math.abs(a.transformacaoLiquida) > 0
          ? `O que a produção consumiu e o que ela entregou diferem em ${moeda(Math.abs(a.transformacaoLiquida))}. Deveriam se anular.`
          : producoes === 0
            ? "Nenhuma produção registrada na semana."
            : `${producoes} ${plural(producoes, "produção registrada", "produções registradas")}; o custo do que entrou é igual ao do que saiu.`,
      acao: { rotulo: "Ver produção", rota: "/estoque/producao" },
    },
    {
      chave: "PERDAS",
      titulo: "Perdas e quebras",
      situacao: "OK",
      detalhe:
        perdas > 0
          ? `${moeda(perdas)} registrados. Já estão dentro do CMV.`
          : "Nenhuma perda registrada. Se houve descarte, registre antes de fechar — sem registro, ele aparece como consumo sem explicação.",
      acao: { rotulo: "Ver perdas", rota: "/estoque/perdas" },
    },
    {
      chave: "CONTAGENS",
      titulo: "Contagens em andamento",
      situacao: abertas > 0 ? "PENDENTE" : "OK",
      detalhe:
        abertas > 0
          ? `${abertas} ${plural(abertas, "contagem ainda não foi enviada", "contagens ainda não foram enviadas")}.`
          : "Nenhuma contagem pela metade.",
      acao:
        abertas > 0
          ? { rotulo: "Ver contagens", rota: "/estoque/contagens" }
          : null,
    },
    {
      chave: "DIVERGENCIAS",
      titulo: "Contagens aguardando conferência",
      situacao: aguardando > 0 ? "PENDENTE" : "OK",
      detalhe:
        aguardando > 0
          ? `${aguardando} ${plural(aguardando, "contagem espera", "contagens esperam")} aprovação. Só contagem aprovada entra no CMV.`
          : "Nada aguardando conferência.",
      acao:
        aguardando > 0
          ? { rotulo: "Conferir", rota: "/estoque/contagens" }
          : null,
    },
    {
      chave: "CUSTOS",
      titulo: "Custos dos insumos",
      situacao: semCusto > 0 ? "ATENCAO" : "OK",
      detalhe:
        semCusto > 0
          ? `${semCusto} ${plural(semCusto, "insumo com saldo está", "insumos com saldo estão")} sem custo. O estoque ${plural(semCusto, "dele", "deles")} vale zero na conta.`
          : "Todo insumo com saldo tem custo.",
      acao:
        semCusto > 0
          ? { rotulo: "Ver insumos", rota: "/estoque/insumos" }
          : null,
    },
  ];

  // O ESTOQUE FINAL DE UMA SEMANA É O INICIAL DA SEGUINTE. Se a semana
  // anterior foi fechada com um número e esta começa com outro, alguma
  // contagem mudou depois do fechamento — e uma das duas está errada.
  if (fechamentoAnterior?.status === "FECHADO") {
    const finalAnterior = (
      fechamentoAnterior.apuracao as unknown as ApuracaoDoPeriodo
    ).inventarioFinal.totalCentavos;
    const diferenca = apuracao.inventarioInicial.totalCentavos - finalAnterior;
    passos.push({
      chave: "CONTINUIDADE",
      titulo: "Estoque inicial × final da semana anterior",
      situacao: diferenca === 0 ? "OK" : "ATENCAO",
      detalhe:
        diferenca === 0
          ? `O estoque inicial desta semana (${moeda(finalAnterior)}) é o mesmo com que a anterior foi fechada.`
          : `A semana anterior foi fechada com ${moeda(finalAnterior)} de estoque final; esta começa com ${moeda(apuracao.inventarioInicial.totalCentavos)}. Diferença de ${moeda(Math.abs(diferenca))}: uma contagem mudou depois do fechamento.`,
      acao: null,
    });
  }

  passos.push({
    chave: "APURACAO",
    titulo: "Apuração do CMV",
    situacao:
      a.tipo === "REAL" ? "OK" : a.tipo === "ESTIMADO" ? "ATENCAO" : "PENDENTE",
    detalhe:
      a.tipo === "REAL"
        ? "Inventário aprovado de todos os itens nas duas viradas: o CMV é real."
        : a.tipo === "ESTIMADO"
          ? `${a.itens.semContagem} ${plural(a.itens.semContagem, "item ficou", "itens ficaram")} sem contagem numa das viradas. Fechada assim, a semana fica registrada como ESTIMADA — não como real.`
          : "Não há contagem nem compra que sirva de base.",
    acao:
      a.tipo === "REAL"
        ? null
        : { rotulo: "Contar", rota: "/estoque/contagens" },
  });

  const travas = passos.filter((p) => p.situacao === "PENDENTE").length;
  const situacao: SituacaoDaSemana = fechada
    ? "FECHADA"
    : registro
      ? "REABERTA"
      : andamento !== "ENCERRADO"
        ? "EM_ANDAMENTO"
        : aguardando > 0 || abertas > 0
          ? "AGUARDANDO_CONFERENCIA"
          : travas > 0 || a.tipo !== "REAL"
            ? "DADOS_INCOMPLETOS"
            : "PRONTA";

  const ids = [
    registro?.fechadoPorId,
    ...(registro?.revisoes.map((r) => r.usuarioId) ?? []),
  ].filter((id): id is string => !!id);
  const pessoas = ids.length
    ? await db.usuario.findMany({
        where: { id: { in: [...new Set(ids)] } },
        select: { id: true, nome: true },
      })
    : [];
  const nome = new Map(pessoas.map((p) => [p.id, p.nome]));

  return {
    periodo: apuracao.periodo,
    situacao,
    passos,
    apuracao,
    fechamento: registro
      ? {
          id: registro.id,
          versao: registro.versao,
          status: registro.status,
          fechadoEm: registro.fechadoEm.toISOString(),
          fechadoPor: nome.get(registro.fechadoPorId) ?? null,
          motivoReabertura: registro.motivoReabertura,
        }
      : null,
    revisoes: (registro?.revisoes ?? []).map((r) => {
      const foto = r.apuracao as unknown as ApuracaoDoPeriodo;
      return {
        versao: r.versao,
        acao: r.acao,
        motivo: r.motivo,
        quem: nome.get(r.usuarioId) ?? null,
        quando: r.criadoEm.toISOString(),
        cmv: foto.apuracao?.cmv ?? null,
        percentualBps: foto.indicador?.percentualBps ?? null,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// FECHAR E REABRIR
// ---------------------------------------------------------------------------

function exigirFechamento(contexto: ContextoSessao) {
  // Fechar a semana é decidir que o número vale: pede ver custo E poder
  // conferir contagem — a mesma pessoa que aprova o inventário.
  if (
    !pode(contexto, "estoque.custos") ||
    !pode(contexto, "estoque.conferir")
  ) {
    throw new SemPermissao("fechar o CMV da semana");
  }
  const unidade = exigirUnidade(contexto);
  return { organizacaoId: contexto.organizacao.id, unidadeId: unidade.id };
}

const json = (valor: unknown) =>
  JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue;

/**
 * Fecha a semana.
 *
 * Fechar duas vezes é fechar uma: a segunda chamada encontra a semana fechada
 * e devolve a mesma fotografia, sem recalcular nem criar outra revisão.
 *
 * Semana ESTIMADA só fecha com `aceitarEstimado` — e fica registrada como
 * estimada para sempre. É o que impede um inventário cíclico incompleto de
 * virar, no histórico, um CMV real.
 */
export async function fecharSemana(
  contexto: ContextoSessao,
  dia: string,
  opcoes: { aceitarEstimado?: boolean } = {},
  agora: Date = new Date(),
) {
  const escopo = exigirFechamento(contexto);
  const { periodo } = await periodoDaSemana(escopo.unidadeId, dia);

  if (andamentoDoPeriodo(periodo, agora) !== "ENCERRADO") {
    throw new Error("Esta semana ainda não terminou. Feche depois da virada.");
  }

  const estado = await fechamentoDaSemana(contexto, dia, agora);
  if (estado.situacao === "FECHADA") return estado.fechamento!;

  const travas = estado.passos.filter((p) => p.situacao === "PENDENTE");
  if (travas.length > 0) {
    throw new Error(
      `Não dá para fechar ainda: ${travas.map((t) => t.titulo.toLowerCase()).join("; ")}.`,
    );
  }
  if (estado.apuracao.apuracao.tipo !== "REAL" && !opcoes.aceitarEstimado) {
    throw new Error(
      "O CMV desta semana é estimado — falta contagem de alguns itens. Confirme que quer fechar como ESTIMADO.",
    );
  }

  return transacaoSerializavel(async (tx) => {
    const existente = await tx.fechamentoDeCmv.findUnique({
      where: {
        unidadeId_tipo_inicio: {
          unidadeId: escopo.unidadeId,
          tipo: "SEMANA",
          inicio: periodo.inicio,
        },
      },
    });
    if (existente?.status === "FECHADO") return resumoDo(existente);

    const versao = existente ? existente.versao + 1 : 1;
    const registro = existente
      ? await tx.fechamentoDeCmv.update({
          where: { id: existente.id },
          data: {
            status: "FECHADO",
            versao,
            apuracao: json(estado.apuracao),
            fechadoPorId: contexto.usuario.id,
            fechadoEm: agora,
          },
        })
      : await tx.fechamentoDeCmv.create({
          data: {
            unidadeId: escopo.unidadeId,
            tipo: "SEMANA",
            inicio: periodo.inicio,
            fim: periodo.fim,
            apuracao: json(estado.apuracao),
            fechadoPorId: contexto.usuario.id,
            fechadoEm: agora,
          },
        });

    await tx.revisaoDeFechamentoCmv.create({
      data: {
        fechamentoId: registro.id,
        versao,
        acao: existente ? "FECHOU_DE_NOVO" : "FECHOU",
        usuarioId: contexto.usuario.id,
        apuracao: json(estado.apuracao),
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: escopo.organizacaoId,
        unidadeId: escopo.unidadeId,
        usuarioId: contexto.usuario.id,
        entidade: "FechamentoDeCmv",
        entidadeId: registro.id,
        acao: existente ? "ALTEROU" : "CRIOU",
        valoresDepois: {
          status: "FECHADO",
          versao,
          tipo: estado.apuracao.apuracao.tipo,
          cmv: estado.apuracao.apuracao.cmv,
          percentualBps: estado.apuracao.indicador.percentualBps,
        },
      },
    });
    return resumoDo(registro);
  });
}

function resumoDo(r: {
  id: string;
  versao: number;
  status: "FECHADO" | "REABERTO";
  fechadoEm: Date;
}) {
  return {
    id: r.id,
    versao: r.versao,
    status: r.status,
    fechadoEm: r.fechadoEm.toISOString(),
  };
}

/**
 * Reabre uma semana fechada, com o porquê.
 *
 * O número antigo não some: fica na revisão, com quem fechou e quando. Depois
 * de reaberta, a semana volta a mostrar o cálculo de agora — e fecha de novo
 * como uma versão nova.
 */
export async function reabrirSemana(
  contexto: ContextoSessao,
  dia: string,
  motivo: string,
) {
  const escopo = exigirFechamento(contexto);
  const texto = motivo.trim();
  if (texto.length < 5) {
    throw new Error("Escreva por que a semana está sendo reaberta.");
  }
  const { periodo } = await periodoDaSemana(escopo.unidadeId, dia);

  return transacaoSerializavel(async (tx) => {
    const registro = await tx.fechamentoDeCmv.findUnique({
      where: {
        unidadeId_tipo_inicio: {
          unidadeId: escopo.unidadeId,
          tipo: "SEMANA",
          inicio: periodo.inicio,
        },
      },
    });
    if (!registro) throw new Error("Esta semana não foi fechada.");
    if (registro.status === "REABERTO") return;

    await tx.fechamentoDeCmv.update({
      where: { id: registro.id },
      data: {
        status: "REABERTO",
        reabertoPorId: contexto.usuario.id,
        reabertoEm: new Date(),
        motivoReabertura: texto.slice(0, 400),
      },
    });
    await tx.revisaoDeFechamentoCmv.create({
      data: {
        fechamentoId: registro.id,
        versao: registro.versao,
        acao: "REABRIU",
        motivo: texto.slice(0, 400),
        usuarioId: contexto.usuario.id,
        // A fotografia que estava valendo — é ela que a reabertura preserva.
        apuracao: registro.apuracao as Prisma.InputJsonValue,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: escopo.organizacaoId,
        unidadeId: escopo.unidadeId,
        usuarioId: contexto.usuario.id,
        entidade: "FechamentoDeCmv",
        entidadeId: registro.id,
        acao: "ALTEROU",
        valoresAntes: { status: "FECHADO", versao: registro.versao },
        valoresDepois: { status: "REABERTO", motivo: texto.slice(0, 400) },
      },
    });
  });
}

// ---------------------------------------------------------------------------
// A CONFIGURAÇÃO
// ---------------------------------------------------------------------------

export type DadosDaConfiguracao = {
  metaBps: number;
  diaInicialDaSemana: number;
  horaDeCorte: string;
  fuso: string;
  categoriasForaDoCmv: string[];
  categoriasDeEmbalagem: string[];
  embalagensNoCmv: boolean;
  consumoInternoNoCmv: boolean;
  doacoesNoCmv: boolean;
  baseDeReceita: "PRODUTOS" | "TOTAL";
  origemDaReceita: "SAIPOS" | "PDV" | "AMBOS";
  janelaDoInventarioHoras: number;
};

/** Grava as decisões sobre como o CMV da loja é medido. */
export async function salvarConfiguracaoDoCmv(
  contexto: ContextoSessao,
  dados: DadosDaConfiguracao,
) {
  const escopo = exigirFechamento(contexto);
  const anterior = await db.configuracaoDeCmv.findUnique({
    where: { unidadeId: escopo.unidadeId },
  });
  const gravado = await db.configuracaoDeCmv.upsert({
    where: { unidadeId: escopo.unidadeId },
    update: { ...dados, atualizadoPorId: contexto.usuario.id },
    create: {
      unidadeId: escopo.unidadeId,
      ...dados,
      atualizadoPorId: contexto.usuario.id,
    },
  });
  await db.auditoria.create({
    data: {
      organizacaoId: escopo.organizacaoId,
      unidadeId: escopo.unidadeId,
      usuarioId: contexto.usuario.id,
      entidade: "ConfiguracaoDeCmv",
      entidadeId: gravado.id,
      acao: anterior ? "ALTEROU" : "CRIOU",
      valoresAntes: anterior ? json(anterior) : undefined,
      valoresDepois: json(dados),
    },
  });
  return gravado;
}

export { periodoEntre };
export type { Periodo };
