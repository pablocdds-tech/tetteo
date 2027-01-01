import { z } from "zod";

import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";

import { centavos, dataBancaria, diaNoFuso } from "../schemas/bancos";
import {
  CANAL_PDV_TETTEO,
  chaveDoCanal,
  montarMargemPorCanal,
  percentualEmBps,
  taxaDeCanalEntrada,
  type VendasDoCanalNoDia,
} from "../schemas/canais";
import { mesDe } from "../schemas/dre-cascata";
import { diaIntegrado } from "../schemas/financeiro-integrado";
import {
  cmvDaCompetencia,
  diaDeOperacao,
  periodoEntre,
  regrasDoCmvParaOFinanceiro,
} from "./cmv";
import { auditar, transacaoFinanceira } from "./integrado";
import { fusoDaUnidade } from "./titulos-abertos";

/**
 * MARGEM POR CANAL — a leitura.
 *
 * As vendas são as MESMAS que o CMV usa: mesma origem (Saipos, PDV do Tetteo
 * ou as duas, conforme a configuração do CMV), mesmo dia de operação, mesma
 * base de receita, canceladas de fora. Só muda o agrupamento: por canal (a
 * origem da venda) em vez de por dia. Assim a soma da receita de produtos dos
 * canais é o denominador do CMV, e repartir o CMV por ela devolve o CMV
 * inteiro.
 *
 * As tabelas da Saipos e do PDV são só LIDAS, como o CMV as lê. A conta é de
 * `schemas/canais.ts`.
 */
const filtro = z.object({
  de: diaIntegrado.optional(),
  ate: diaIntegrado.optional(),
});

export async function consultarMargemPorCanal(
  ctx: ContextoSessao,
  entrada: unknown = {},
) {
  const pedido = filtro.parse(entrada);
  // Confere `financeiro.ver` + `financeiro.resultado` e a unidade ativa.
  const { escopo, configuracao } = await regrasDoCmvParaOFinanceiro(ctx);
  const { taxas, hoje } = await transacaoFinanceira(
    ctx,
    "financeiro.resultado",
    async (tx, u) => ({
      hoje: diaNoFuso(new Date(), await fusoDaUnidade(tx, u)),
      taxas: await tx.taxaDeCanal.findMany({
        where: { unidadeId: u },
        orderBy: [{ canal: "asc" }, { vigenteDesde: "asc" }],
      }),
    }),
  );
  const mes = mesDe(hoje);
  const periodo =
    pedido.de && pedido.ate && pedido.de <= pedido.ate
      ? { de: pedido.de, ate: pedido.ate }
      : pedido.de && !pedido.ate
        ? { de: pedido.de, ate: mesDe(pedido.de).ate }
        : mes;
  const limites = periodoEntre(
    periodo.de,
    periodo.ate,
    configuracao.calendario,
  );
  const [saipos, pdv, cmv] = await Promise.all([
    configuracao.origemDaReceita === "PDV"
      ? []
      : db.saiposVenda.findMany({
          where: {
            ...escopo,
            excluidoEm: null,
            cancelada: false,
            dataTurno: { gte: periodo.de, lte: periodo.ate },
          },
          select: {
            dataTurno: true,
            origem: true,
            totalCentavos: true,
            complemento: {
              select: { entregaCentavos: true, servicoCentavos: true },
            },
          },
        }),
    configuracao.origemDaReceita === "SAIPOS"
      ? []
      : db.pdvVenda.findMany({
          where: {
            ...escopo,
            criadaEm: { gte: limites.inicio, lt: limites.fim },
            status: { not: "CANCELADA" },
          },
          select: {
            criadaEm: true,
            subtotalCentavos: true,
            descontoCentavos: true,
            totalCentavos: true,
          },
        }),
    cmvDaCompetencia(ctx, periodo.de, periodo.ate),
  ]);

  const total = configuracao.baseDeReceita === "TOTAL";
  const linhas = new Map<string, VendasDoCanalNoDia>();
  const somar = (
    canal: string,
    dia: string,
    totalCentavos: number,
    produtosCentavos: number,
  ) => {
    const chave = `${canal}|${dia}`;
    const l = linhas.get(chave) ?? {
      canal,
      dia,
      vendas: 0,
      totalCentavos: 0,
      produtosCentavos: 0,
    };
    l.vendas += 1;
    l.totalCentavos += totalCentavos;
    l.produtosCentavos += produtosCentavos;
    linhas.set(chave, l);
  };
  let semOrigem = 0;
  for (const s of saipos) {
    if (!s.origem?.trim()) semOrigem += 1;
    // A mesma regra do CMV: entrega e serviço não são venda de comida; sem o
    // detalhe das taxas, vale o total.
    const produtos =
      total || !s.complemento
        ? s.totalCentavos
        : s.totalCentavos -
          (s.complemento.entregaCentavos ?? 0) -
          (s.complemento.servicoCentavos ?? 0);
    somar(chaveDoCanal(s.origem), s.dataTurno, s.totalCentavos, produtos);
  }
  for (const p of pdv)
    somar(
      CANAL_PDV_TETTEO,
      diaDeOperacao(p.criadaEm, configuracao.calendario),
      p.totalCentavos,
      total ? p.totalCentavos : p.subtotalCentavos - p.descontoCentavos,
    );

  const regras = taxas.map((t) => ({
    id: t.id,
    canal: t.canal,
    vigenteDesde: t.vigenteDesde.toISOString().slice(0, 10),
    percentualBps: t.percentualBps,
    fixoCentavos: t.fixoCentavos,
  }));
  const margem = montarMargemPorCanal({
    vendas: [...linhas.values()],
    taxas: regras,
    cmv: {
      tipo: cmv.apuracao.tipo,
      centavos: cmv.apuracao.cmv,
      receitaCentavos: cmv.receita.centavos,
    },
    ultimoDia: periodo.ate,
  });
  return {
    unidade: ctx.unidadeAtiva!.nome,
    hoje,
    periodo,
    mesAtual: mes,
    margem,
    /** Todas as regras cadastradas, para o histórico de vigência. */
    taxas: regras,
    cmv: {
      tipo: cmv.apuracao.tipo,
      centavos: cmv.apuracao.cmv,
      receitaCentavos: cmv.receita.centavos,
      metodo: cmv.apuracao.metodo,
    },
    origemDaReceita: configuracao.origemDaReceita,
    baseDeReceita: configuracao.baseDeReceita,
    /** Vendas da Saipos sem origem: ficam num canal à parte, para conferir. */
    semOrigem,
    permissoes: {
      // Cadastrar taxa é cadastro; a tela já exige ver o resultado.
      editar: pode(ctx, "financeiro.lancar"),
    },
  };
}

export type DadosDosCanais = Awaited<
  ReturnType<typeof consultarMargemPorCanal>
>;

/**
 * Cadastra (ou corrige) a taxa de um canal a partir de uma data. A chave é
 * (canal, vigência): salvar duas vezes a mesma vigência atualiza a mesma
 * linha — o duplo clique não cria duas regras. Mudar a taxa daqui para a
 * frente é cadastrar outra vigência; o passado fica com a regra antiga.
 */
export async function salvarTaxaDeCanal(ctx: ContextoSessao, entrada: unknown) {
  const dados = taxaDeCanalEntrada.parse(entrada);
  // A tela é do resultado: quem cadastra precisa enxergá-la.
  await regrasDoCmvParaOFinanceiro(ctx);
  return transacaoFinanceira(ctx, "financeiro.lancar", async (tx, u) => {
    const onde = {
      unidadeId_canal_vigenteDesde: {
        unidadeId: u,
        canal: dados.canal,
        vigenteDesde: dataBancaria(dados.vigenteDesde),
      },
    };
    const valores = {
      percentualBps: percentualEmBps(dados.percentual)!,
      fixoCentavos: Number(centavos(dados.fixo)),
    };
    const antes = await tx.taxaDeCanal.findUnique({ where: onde });
    const salva = await tx.taxaDeCanal.upsert({
      where: onde,
      update: valores,
      create: {
        ...valores,
        organizacaoId: ctx.organizacao.id,
        unidadeId: u,
        canal: dados.canal,
        vigenteDesde: dataBancaria(dados.vigenteDesde),
        criadoPorId: ctx.usuario.id,
      },
    });
    await auditar(tx, ctx, "TaxaDeCanal", salva.id, antes, salva);
    return { id: salva.id };
  });
}
