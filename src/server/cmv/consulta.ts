import {
  emCentavos,
  emCustoExato,
  emMilesimos,
  valorDaQuantidade,
} from "@/lib/exato";
import { db } from "@/server/db";

import {
  apurarCmv,
  apurarTeorico,
  indicadorDeCmv,
  REGRAS_PADRAO,
  SALDO_ZERO,
  type Apuracao,
  type CmvTeorico,
  type IndicadorDeCmv,
  type InsumoNoPeriodo,
  type RegrasDoCmv,
  type Saldo,
} from "./apuracao";
import {
  CALENDARIO_PADRAO,
  diaDeOperacao,
  type Calendario,
  type Periodo,
} from "./periodo";

/**
 * O CMV A PARTIR DO BANCO.
 *
 * A conta mora em `apuracao.ts`, pura e testada. Aqui a responsabilidade é
 * juntar as peças CERTAS — e a escolha das peças é onde um CMV engana:
 *
 *   INVENTÁRIO   só contagem APROVADA, e só a que representa a virada do
 *                período (dentro da janela configurada). Um insumo guardado
 *                em dois lugares só é "contado" se os dois foram contados.
 *   COMPRAS      a nota entra pelo dia em que a mercadoria CHEGOU, não pelo
 *                dia em que foi paga nem pelo dia em que foi digitada.
 *   RECEITA      as vendas do PDV (Saipos e o do Tetteo), pelo dia de
 *                operação. Nunca o repasse do marketplace: repasse é dinheiro
 *                que entrou, já sem a comissão, e usá-lo como receita
 *                descontaria a comissão do CMV e de novo da DRE.
 *
 * Toda leitura passa pela organização e pela unidade de quem pergunta. A
 * permissão é conferida por quem chama — o serviço do Estoque ou o do
 * Financeiro —, cada um com o seu vocabulário.
 */

export type Escopo = { organizacaoId: string; unidadeId: string };

export type ConfiguracaoDoCmv = {
  regras: RegrasDoCmv;
  calendario: Calendario;
  /** PRODUTOS (sem entrega e serviço) ou TOTAL. */
  baseDeReceita: "PRODUTOS" | "TOTAL";
  /** SAIPOS, PDV ou AMBOS. */
  origemDaReceita: "SAIPOS" | "PDV" | "AMBOS";
  janelaDoInventarioHoras: number;
  /** Ninguém gravou ainda: valem os padrões do cálculo. */
  ehPadrao: boolean;
};

export async function configuracaoDoCmv(
  unidadeId: string,
): Promise<ConfiguracaoDoCmv> {
  const c = await db.configuracaoDeCmv.findUnique({ where: { unidadeId } });
  if (!c) {
    return {
      regras: REGRAS_PADRAO,
      calendario: CALENDARIO_PADRAO,
      baseDeReceita: "PRODUTOS",
      origemDaReceita: "AMBOS",
      janelaDoInventarioHoras: 12,
      ehPadrao: true,
    };
  }
  return {
    regras: {
      metaBps: c.metaBps,
      categoriasForaDoCmv: c.categoriasForaDoCmv,
      categoriasDeEmbalagem: c.categoriasDeEmbalagem,
      embalagensNoCmv: c.embalagensNoCmv,
      consumoInternoNoCmv: c.consumoInternoNoCmv,
      doacoesNoCmv: c.doacoesNoCmv,
    },
    calendario: {
      fuso: c.fuso,
      horaDeCorte: c.horaDeCorte,
      diaInicialDaSemana: c.diaInicialDaSemana,
    },
    baseDeReceita: c.baseDeReceita === "TOTAL" ? "TOTAL" : "PRODUTOS",
    origemDaReceita:
      c.origemDaReceita === "SAIPOS" || c.origemDaReceita === "PDV"
        ? c.origemDaReceita
        : "AMBOS",
    janelaDoInventarioHoras: c.janelaDoInventarioHoras,
    ehPadrao: false,
  };
}

// ---------------------------------------------------------------------------
// A BASE — tudo o que um intervalo precisa, lido uma vez
// ---------------------------------------------------------------------------

type ContagemDaBase = {
  id: string;
  referencia: Date;
  localId: string | null;
  local: string | null;
  itens: Map<string, Saldo | null>;
};

type NotaDaBase = {
  id: string;
  numero: string | null;
  fornecedor: string;
  dia: string;
  recebidaEm: Date;
  valorCentavos: number;
  itens: { insumoId: string; milesimos: number; centavos: number }[];
};

type MovimentoDaBase = {
  tipo: string;
  insumoId: string;
  milesimos: number;
  centavos: number;
  ocorridoEm: Date;
};

type VendaDoDia = {
  dia: string;
  origem: "SAIPOS" | "PDV";
  vendas: number;
  canceladas: number;
  totalCentavos: number;
  produtosCentavos: number;
  descontosCentavos: number;
  semDetalhe: number;
};

export type BaseDoCmv = {
  configuracao: ConfiguracaoDoCmv;
  insumos: Map<
    string,
    { nome: string; categoria: string | null; unidade: string }
  >;
  /** Lugares em que cada insumo tem saldo diferente de zero. */
  lugaresComSaldo: Map<string, Set<string>>;
  contagens: ContagemDaBase[];
  notas: NotaDaBase[];
  movimentos: MovimentoDaBase[];
  vendas: VendaDoDia[];
  /** Quando as vendas da Saipos foram sincronizadas pela última vez. */
  saiposAte: Date | null;
  lidoEm: Date;
};

/**
 * O dia em que a nota chegou.
 *
 * O formulário pede só a data, e ela é gravada como meia-noite no fuso do
 * servidor — antes da hora de corte, o que a empurraria para o dia de
 * operação anterior. Nota que só tem data vale pelo dia que foi digitado;
 * nota com hora de verdade (recebimento de Compras) vale pelo dia de operação.
 */
function diaDaNota(recebidaEm: Date, calendario: Calendario) {
  const soData =
    recebidaEm.getHours() === 0 &&
    recebidaEm.getMinutes() === 0 &&
    recebidaEm.getSeconds() === 0 &&
    recebidaEm.getMilliseconds() === 0;
  if (!soData) return diaDeOperacao(recebidaEm, calendario);
  const m = String(recebidaEm.getMonth() + 1).padStart(2, "0");
  const d = String(recebidaEm.getDate()).padStart(2, "0");
  return `${recebidaEm.getFullYear()}-${m}-${d}`;
}

const HORA = 3_600_000;

/** Lê, de uma vez, tudo o que os períodos entre `de` e `ate` precisam. */
export async function carregarBaseDoCmv(
  escopo: Escopo,
  de: Periodo,
  ate: Periodo,
  configuracao?: ConfiguracaoDoCmv,
): Promise<BaseDoCmv> {
  const config = configuracao ?? (await configuracaoDoCmv(escopo.unidadeId));
  const folga = config.janelaDoInventarioHoras * HORA;
  const inicio = new Date(de.inicio.getTime() - folga);
  const fim = new Date(ate.fim.getTime() + folga);

  const [
    insumos,
    posicoes,
    contagens,
    notas,
    movimentos,
    saipos,
    pdv,
    vinculo,
  ] = await Promise.all([
    db.insumo.findMany({
      where: { organizacaoId: escopo.organizacaoId, excluidoEm: null },
      select: {
        id: true,
        nome: true,
        categoria: true,
        unidadeMedida: true,
        unidadeRotulo: true,
      },
    }),
    db.posicaoEstoque.findMany({
      where: { unidadeId: escopo.unidadeId, quantidade: { not: 0 } },
      select: { insumoId: true, localId: true },
    }),
    db.contagem.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        status: "FECHADA",
        canceladaEm: null,
        referencia: { gte: inicio, lte: fim },
      },
      select: {
        id: true,
        referencia: true,
        localId: true,
        local: { select: { nome: true } },
        itens: {
          select: { insumoId: true, quantidade: true, custoUnitario: true },
        },
      },
    }),
    db.notaEntrada.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        status: "LANCADA",
        canceladaEm: null,
        recebidaEm: {
          gte: new Date(de.inicio.getTime() - 36 * HORA),
          lt: new Date(ate.fim.getTime() + 36 * HORA),
        },
      },
      select: {
        id: true,
        numero: true,
        recebidaEm: true,
        valorTotal: true,
        fornecedor: { select: { nome: true } },
        itens: {
          select: { insumoId: true, quantidade: true, valorTotal: true },
        },
      },
    }),
    db.movimentoEstoque.findMany({
      where: {
        unidadeId: escopo.unidadeId,
        ocorridoEm: { gte: de.inicio, lt: ate.fim },
        tipo: { notIn: ["TRANSFERENCIA", "ENTRADA"] },
      },
      select: {
        tipo: true,
        insumoId: true,
        quantidade: true,
        custoUnitario: true,
        ocorridoEm: true,
        motivo: true,
      },
    }),
    config.origemDaReceita === "PDV"
      ? []
      : db.saiposVenda.findMany({
          where: {
            organizacaoId: escopo.organizacaoId,
            unidadeId: escopo.unidadeId,
            excluidoEm: null,
            dataTurno: { gte: de.primeiroDia, lte: ate.ultimoDia },
          },
          select: {
            dataTurno: true,
            totalCentavos: true,
            cancelada: true,
            complemento: {
              select: {
                descontoCentavos: true,
                entregaCentavos: true,
                servicoCentavos: true,
              },
            },
          },
        }),
    config.origemDaReceita === "SAIPOS"
      ? []
      : db.pdvVenda.findMany({
          where: {
            organizacaoId: escopo.organizacaoId,
            unidadeId: escopo.unidadeId,
            criadaEm: { gte: de.inicio, lt: ate.fim },
          },
          select: {
            criadaEm: true,
            status: true,
            subtotalCentavos: true,
            descontoCentavos: true,
            totalCentavos: true,
          },
        }),
    db.saiposVinculo.findFirst({
      where: {
        organizacaoId: escopo.organizacaoId,
        unidadeId: escopo.unidadeId,
      },
      select: { ultimoSucessoEm: true },
    }),
  ]);

  const lugaresComSaldo = new Map<string, Set<string>>();
  for (const p of posicoes) {
    const lugares = lugaresComSaldo.get(p.insumoId) ?? new Set<string>();
    lugares.add(p.localId);
    lugaresComSaldo.set(p.insumoId, lugares);
  }

  // ---- Vendas por dia de operação ----
  const porDia = new Map<string, VendaDoDia>();
  const diaDe = (dia: string, origem: "SAIPOS" | "PDV") => {
    const chave = `${origem}:${dia}`;
    let v = porDia.get(chave);
    if (!v) {
      v = {
        dia,
        origem,
        vendas: 0,
        canceladas: 0,
        totalCentavos: 0,
        produtosCentavos: 0,
        descontosCentavos: 0,
        semDetalhe: 0,
      };
      porDia.set(chave, v);
    }
    return v;
  };
  for (const s of saipos) {
    const v = diaDe(s.dataTurno, "SAIPOS");
    if (s.cancelada) {
      v.canceladas += 1;
      continue;
    }
    v.vendas += 1;
    v.totalCentavos += s.totalCentavos;
    if (s.complemento) {
      // O total da Saipos inclui a taxa de entrega e a de serviço. Nenhuma
      // das duas é venda de comida: a entrega paga o motoboy, o serviço vai
      // para a equipe. O desconto já vem abatido do total.
      v.produtosCentavos +=
        s.totalCentavos -
        (s.complemento.entregaCentavos ?? 0) -
        (s.complemento.servicoCentavos ?? 0);
      v.descontosCentavos += s.complemento.descontoCentavos ?? 0;
    } else {
      // Sem o detalhe das taxas, vale o total — e a tela diz quantas vendas
      // ficaram assim.
      v.produtosCentavos += s.totalCentavos;
      v.semDetalhe += 1;
    }
  }
  for (const p of pdv) {
    const v = diaDe(diaDeOperacao(p.criadaEm, config.calendario), "PDV");
    if (p.status === "CANCELADA") {
      v.canceladas += 1;
      continue;
    }
    v.vendas += 1;
    v.totalCentavos += p.totalCentavos;
    v.produtosCentavos += p.subtotalCentavos - p.descontoCentavos;
    v.descontosCentavos += p.descontoCentavos;
  }

  return {
    configuracao: config,
    insumos: new Map(
      insumos.map((i) => [
        i.id,
        {
          nome: i.nome,
          categoria: i.categoria,
          unidade: i.unidadeRotulo ?? i.unidadeMedida,
        },
      ]),
    ),
    lugaresComSaldo,
    contagens: contagens.map((c) => ({
      id: c.id,
      referencia: c.referencia,
      localId: c.localId,
      local: c.local?.nome ?? null,
      itens: new Map(
        c.itens.map((i) => {
          if (i.quantidade === null) return [i.insumoId, null];
          const milesimos = emMilesimos(i.quantidade);
          return [
            i.insumoId,
            {
              milesimos,
              centavos: valorDaQuantidade(
                milesimos,
                emCustoExato(i.custoUnitario),
              ),
            },
          ];
        }),
      ),
    })),
    notas: notas.map((n) => ({
      id: n.id,
      numero: n.numero,
      fornecedor: n.fornecedor.nome,
      dia: diaDaNota(n.recebidaEm, config.calendario),
      recebidaEm: n.recebidaEm,
      valorCentavos: emCentavos(n.valorTotal),
      itens: n.itens.map((i) => ({
        insumoId: i.insumoId,
        milesimos: emMilesimos(i.quantidade),
        centavos: emCentavos(i.valorTotal),
      })),
    })),
    movimentos: movimentos.map((m) => {
      const milesimos = emMilesimos(m.quantidade);
      return {
        // O ajuste guarda o sentido no motivo; aqui ele vira dois tipos.
        tipo:
          m.tipo === "AJUSTE"
            ? m.motivo?.startsWith("Sobrou")
              ? "AJUSTE_SOBRA"
              : "AJUSTE_FALTA"
            : m.tipo,
        insumoId: m.insumoId,
        milesimos,
        centavos: valorDaQuantidade(milesimos, emCustoExato(m.custoUnitario)),
        ocorridoEm: m.ocorridoEm,
      };
    }),
    vendas: [...porDia.values()],
    saiposAte: vinculo?.ultimoSucessoEm ?? null,
    lidoEm: new Date(),
  };
}

// ---------------------------------------------------------------------------
// O INVENTÁRIO DE UMA VIRADA
// ---------------------------------------------------------------------------

export type InventarioDaVirada = {
  instante: Date;
  /** As contagens aprovadas que valeram para esta virada. */
  contagens: { id: string; referencia: Date; local: string | null }[];
  /** Saldo por insumo — só dos que foram contados em TODOS os seus lugares. */
  saldos: Map<string, Saldo>;
  totalCentavos: number;
};

/**
 * O inventário que representa uma virada de período.
 *
 * Vale a contagem aprovada mais próxima da virada, dentro da janela. Um
 * insumo que mora na câmara fria e na bancada só tem inventário se os DOIS
 * lugares foram contados — a contagem de um lugar só não é o estoque da loja,
 * e tratá-la como tal faria o resto do saldo virar consumo.
 */
export function inventarioDaVirada(
  base: BaseDoCmv,
  instante: Date,
): InventarioDaVirada {
  const janela = base.configuracao.janelaDoInventarioHoras * HORA;
  const distancia = (c: ContagemDaBase) =>
    Math.abs(c.referencia.getTime() - instante.getTime());
  const naJanela = base.contagens
    .filter((c) => distancia(c) <= janela)
    .sort((a, b) => distancia(a) - distancia(b));

  const daLoja = naJanela.find((c) => c.localId === null) ?? null;
  const porLugar = new Map<string, ContagemDaBase>();
  for (const c of naJanela) {
    if (c.localId && !porLugar.has(c.localId)) porLugar.set(c.localId, c);
  }

  const saldos = new Map<string, Saldo>();
  const usadas = new Set<ContagemDaBase>();

  const candidatos = new Set<string>();
  for (const c of naJanela) for (const id of c.itens.keys()) candidatos.add(id);

  for (const insumoId of candidatos) {
    // A contagem da loja inteira, quando existe e contou o item, resolve.
    const naLoja = daLoja?.itens.get(insumoId);
    if (daLoja && naLoja) {
      saldos.set(insumoId, naLoja);
      usadas.add(daLoja);
      continue;
    }

    // Senão, é preciso ter contado todos os lugares onde o item existe.
    const lugares = new Set(base.lugaresComSaldo.get(insumoId) ?? []);
    for (const [localId, c] of porLugar) {
      if (c.itens.has(insumoId)) lugares.add(localId);
    }
    if (lugares.size === 0) continue;

    let completo = true;
    let soma: Saldo = { milesimos: 0, centavos: 0 };
    const desta: ContagemDaBase[] = [];
    for (const localId of lugares) {
      const c = porLugar.get(localId);
      const item = c?.itens.get(insumoId);
      if (!c || !item) {
        completo = false;
        break;
      }
      soma = {
        milesimos: soma.milesimos + item.milesimos,
        centavos: soma.centavos + item.centavos,
      };
      desta.push(c);
    }
    if (!completo) continue;
    saldos.set(insumoId, soma);
    desta.forEach((c) => usadas.add(c));
  }

  let totalCentavos = 0;
  for (const s of saldos.values()) totalCentavos += s.centavos;

  return {
    instante,
    contagens: [...usadas]
      .sort((a, b) => a.referencia.getTime() - b.referencia.getTime())
      .map((c) => ({ id: c.id, referencia: c.referencia, local: c.local })),
    saldos,
    totalCentavos,
  };
}

// ---------------------------------------------------------------------------
// A APURAÇÃO DE UM PERÍODO
// ---------------------------------------------------------------------------

export type ReceitaDoPeriodo = {
  /** `null` quando não há nenhuma venda registrada — não é zero. */
  centavos: number | null;
  totalBruto: number;
  vendas: number;
  canceladas: number;
  descontos: number;
  porOrigem: { origem: "SAIPOS" | "PDV"; centavos: number; vendas: number }[];
  /** Vendas sem o detalhe de taxas: entraram pelo total. */
  semDetalhe: number;
  base: "PRODUTOS" | "TOTAL";
};

export type ApuracaoDoPeriodo = {
  periodo: {
    tipo: Periodo["tipo"];
    primeiroDia: string;
    ultimoDia: string;
    inicio: string;
    fim: string;
    rotulo: string;
  };
  apuracao: Apuracao;
  receita: ReceitaDoPeriodo;
  indicador: IndicadorDeCmv;
  teorico: CmvTeorico;
  inventarioInicial: {
    totalCentavos: number;
    contagens: { id: string; referencia: string; local: string | null }[];
  };
  inventarioFinal: {
    totalCentavos: number;
    contagens: { id: string; referencia: string; local: string | null }[];
  };
  /** As notas que formam as compras — para navegar até a origem. */
  notas: {
    id: string;
    numero: string | null;
    fornecedor: string;
    dia: string;
    centavos: number;
  }[];
  /** Ajustes de contagem aplicados no período (informativo). */
  ajustes: { faltas: number; sobras: number };
  atualizadoEm: string;
};

const soma = (a: Saldo, milesimos: number, centavos: number): Saldo => ({
  milesimos: a.milesimos + milesimos,
  centavos: a.centavos + centavos,
});

/** Apura um período a partir de uma base já lida. */
export function apurarPeriodo(
  base: BaseDoCmv,
  periodo: Periodo,
): ApuracaoDoPeriodo {
  const config = base.configuracao;
  const inicial = inventarioDaVirada(base, periodo.inicio);
  const final = inventarioDaVirada(base, periodo.fim);

  const notas = base.notas.filter(
    (n) => n.dia >= periodo.primeiroDia && n.dia <= periodo.ultimoDia,
  );
  const movimentos = base.movimentos.filter(
    (m) => m.ocorridoEm >= periodo.inicio && m.ocorridoEm < periodo.fim,
  );

  type Acumulado = Omit<
    InsumoNoPeriodo,
    | "insumoId"
    | "nome"
    | "categoria"
    | "unidade"
    | "inicial"
    | "final"
    | "temSaldoNoSistema"
  >;
  const acumulados = new Map<string, Acumulado>();
  const de = (insumoId: string) => {
    let a = acumulados.get(insumoId);
    if (!a) {
      a = {
        compras: SALDO_ZERO,
        devolucoes: SALDO_ZERO,
        produzido: SALDO_ZERO,
        usadoEmProducao: SALDO_ZERO,
        perdas: 0,
        quebras: 0,
        consumoInterno: 0,
        doacoes: 0,
      };
      acumulados.set(insumoId, a);
    }
    return a;
  };

  for (const n of notas) {
    for (const i of n.itens) {
      const a = de(i.insumoId);
      a.compras = soma(a.compras, i.milesimos, i.centavos);
    }
  }

  let custoDasVendas = 0;
  let custoDosEstornos = 0;
  const ajustes = { faltas: 0, sobras: 0 };

  for (const m of movimentos) {
    const a = de(m.insumoId);
    switch (m.tipo) {
      case "DEVOLUCAO":
        a.devolucoes = soma(a.devolucoes, m.milesimos, m.centavos);
        break;
      case "PRODUCAO_ENTRADA":
        a.produzido = soma(a.produzido, m.milesimos, m.centavos);
        break;
      case "PRODUCAO_CONSUMO":
        a.usadoEmProducao = soma(a.usadoEmProducao, m.milesimos, m.centavos);
        break;
      case "PERDA":
        a.perdas += m.centavos;
        break;
      case "QUEBRA":
        a.quebras += m.centavos;
        break;
      case "CONSUMO_INTERNO":
        a.consumoInterno += m.centavos;
        break;
      case "DOACAO":
        a.doacoes += m.centavos;
        break;
      case "VENDA":
        custoDasVendas += m.centavos;
        break;
      case "ESTORNO_VENDA":
        custoDosEstornos += m.centavos;
        break;
      case "AJUSTE_FALTA":
        ajustes.faltas += m.centavos;
        break;
      case "AJUSTE_SOBRA":
        ajustes.sobras += m.centavos;
        break;
    }
  }

  const ids = new Set<string>([
    ...acumulados.keys(),
    ...inicial.saldos.keys(),
    ...final.saldos.keys(),
    ...base.lugaresComSaldo.keys(),
  ]);

  const insumos: InsumoNoPeriodo[] = [];
  for (const insumoId of ids) {
    const cadastro = base.insumos.get(insumoId);
    if (!cadastro) continue;
    const a = acumulados.get(insumoId);
    insumos.push({
      insumoId,
      nome: cadastro.nome,
      categoria: cadastro.categoria,
      unidade: cadastro.unidade,
      inicial: inicial.saldos.get(insumoId) ?? null,
      final: final.saldos.get(insumoId) ?? null,
      compras: a?.compras ?? SALDO_ZERO,
      devolucoes: a?.devolucoes ?? SALDO_ZERO,
      produzido: a?.produzido ?? SALDO_ZERO,
      usadoEmProducao: a?.usadoEmProducao ?? SALDO_ZERO,
      perdas: a?.perdas ?? 0,
      quebras: a?.quebras ?? 0,
      consumoInterno: a?.consumoInterno ?? 0,
      doacoes: a?.doacoes ?? 0,
      temSaldoNoSistema: base.lugaresComSaldo.has(insumoId),
    });
  }

  const apuracao = apurarCmv(insumos, config.regras);

  // ---- Receita ----
  const vendas = base.vendas.filter(
    (v) => v.dia >= periodo.primeiroDia && v.dia <= periodo.ultimoDia,
  );
  const porOrigem = (["SAIPOS", "PDV"] as const)
    .map((origem) => {
      const dela = vendas.filter((v) => v.origem === origem);
      return {
        origem,
        vendas: dela.reduce((s, v) => s + v.vendas, 0),
        centavos: dela.reduce(
          (s, v) =>
            s +
            (config.baseDeReceita === "TOTAL"
              ? v.totalCentavos
              : v.produtosCentavos),
          0,
        ),
      };
    })
    .filter((o) => o.vendas > 0);
  const quantasVendas = vendas.reduce((s, v) => s + v.vendas, 0);
  const receita: ReceitaDoPeriodo = {
    centavos:
      quantasVendas === 0
        ? null
        : porOrigem.reduce((s, o) => s + o.centavos, 0),
    totalBruto: vendas.reduce((s, v) => s + v.totalCentavos, 0),
    vendas: quantasVendas,
    canceladas: vendas.reduce((s, v) => s + v.canceladas, 0),
    descontos: vendas.reduce((s, v) => s + v.descontosCentavos, 0),
    porOrigem,
    semDetalhe: vendas.reduce((s, v) => s + v.semDetalhe, 0),
    base: config.baseDeReceita,
  };

  const receitaDoPdv = porOrigem.find((o) => o.origem === "PDV")?.centavos ?? 0;

  return {
    periodo: {
      tipo: periodo.tipo,
      primeiroDia: periodo.primeiroDia,
      ultimoDia: periodo.ultimoDia,
      inicio: periodo.inicio.toISOString(),
      fim: periodo.fim.toISOString(),
      rotulo: periodo.rotulo,
    },
    apuracao,
    receita,
    indicador: indicadorDeCmv(
      apuracao.cmv,
      receita.centavos,
      config.regras.metaBps,
    ),
    teorico: apurarTeorico({
      custoDasVendas,
      custoDosEstornos,
      receitaCoberta: custoDasVendas > 0 ? receitaDoPdv : 0,
      receitaTotal: receita.centavos,
    }),
    inventarioInicial: {
      totalCentavos: inicial.totalCentavos,
      contagens: inicial.contagens.map((c) => ({
        ...c,
        referencia: c.referencia.toISOString(),
      })),
    },
    inventarioFinal: {
      totalCentavos: final.totalCentavos,
      contagens: final.contagens.map((c) => ({
        ...c,
        referencia: c.referencia.toISOString(),
      })),
    },
    notas: notas
      .map((n) => ({
        id: n.id,
        numero: n.numero,
        fornecedor: n.fornecedor,
        dia: n.dia,
        centavos: n.valorCentavos,
      }))
      .sort((a, b) => b.centavos - a.centavos),
    ajustes,
    atualizadoEm: base.lidoEm.toISOString(),
  };
}

/** Atalho: lê a base e apura um período só. */
export async function apurarCmvDoPeriodo(escopo: Escopo, periodo: Periodo) {
  const base = await carregarBaseDoCmv(escopo, periodo, periodo);
  return apurarPeriodo(base, periodo);
}
