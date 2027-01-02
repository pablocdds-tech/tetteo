import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { emCustoExato, emMilesimos, valorDaQuantidade } from "@/lib/exato";
import { SemPermissao } from "@/lib/erros";
import { sigla } from "@/lib/unidades";
import {
  configuracaoDoCmv,
  painelDoCmv,
  semanaDe,
  type PeriodoDoPainel,
} from "@/server/cmv";
import { db } from "@/server/db";

import type { LembreteDeRotina } from "../schemas/lembretes";

import { exigirUnidade } from "./contagens";
import { listarDespensa } from "./despensa";
import { lembretesDeQuemOlha } from "./lembretes";
import { listarRotinas } from "./rotinas";
import { resumoDeValidades, type ResumoDeValidades } from "./validades";

/**
 * A VISÃO GERAL DO ESTOQUE.
 *
 * A primeira tela responde o que cada pessoa veio perguntar — e são
 * perguntas diferentes:
 *
 *   quem conta      "tem contagem para mim?"
 *   quem confere    "tem contagem esperando aprovação?"
 *   quem compra     "o que está acabando?"
 *   o dono          "quanto vale o estoque, quanto perdi, como está o CMV?"
 *
 * Cada bloco só é lido se a pessoa pode vê-lo. Custo e CMV não são
 * consultados para quem não tem `estoque.custos` — o que não foi lido não
 * aparece por descuido numa tela.
 */

export type ContagemPendente = {
  id: string;
  titulo: string;
  local: string | null;
  status: "ABERTA" | "ENVIADA" | "RECONTAGEM";
  contados: number;
  itens: number;
  referencia: string;
  /** Esta contagem está atribuída a quem está olhando. */
  minha: boolean;
};

export type VisaoGeralDoEstoque = {
  contagens: ContagemPendente[];
  rotinas: {
    id: string;
    nome: string;
    local: string | null;
    status: "aguardando" | "atrasada";
    horario: string | null;
  }[];
  ultimaContagem: { referencia: string; local: string | null } | null;
  aRepor: {
    total: number;
    /** `disponivel` é `null` para quem conta e não confere. */
    itens: { nome: string; disponivel: string | null; minimo: string }[];
  };
  nuncaContados: number;
  /** Os lotes com data: vencidos e vencendo em 7 dias. */
  validades: ResumoDeValidades;
  /** Rotina perto do limite ou atrasada, para quem conta ou confere. */
  lembretes: LembreteDeRotina[];
  /** Só para quem vê custos. */
  dinheiro: {
    valorEmEstoque: number;
    itensForaDoValor: number;
    perdasDaSemana: number;
    perdasRegistros: number;
    divergenciasDaSemana: { faltas: number; sobras: number };
    cmvDoMes: PeriodoDoPainel;
    cmvDaSemana: PeriodoDoPainel;
  } | null;
};

export async function visaoGeralDoEstoque(
  contexto: ContextoSessao,
  agora: Date = new Date(),
): Promise<VisaoGeralDoEstoque> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const podeVerCustos = pode(contexto, "estoque.custos");

  const [despensa, rotinas, validades, lembretes, pendentes, ultima] =
    await Promise.all([
      listarDespensa(contexto),
      listarRotinas(contexto),
      resumoDeValidades(contexto, agora),
      lembretesDeQuemOlha(contexto, agora),
      db.contagem.findMany({
        where: {
          unidadeId: unidade.id,
          status: { in: ["ABERTA", "ENVIADA", "RECONTAGEM"] },
          canceladaEm: null,
        },
        orderBy: { referencia: "desc" },
        take: 20,
        select: {
          id: true,
          descricao: true,
          status: true,
          referencia: true,
          responsavelId: true,
          abertaPorId: true,
          local: { select: { nome: true } },
          itens: { select: { quantidade: true, marcacao: true } },
        },
      }),
      db.contagem.findFirst({
        where: { unidadeId: unidade.id, status: "FECHADA", canceladaEm: null },
        orderBy: { referencia: "desc" },
        select: { referencia: true, local: { select: { nome: true } } },
      }),
    ]);

  let dinheiro: VisaoGeralDoEstoque["dinheiro"] = null;
  if (podeVerCustos) {
    const escopo = {
      organizacaoId: contexto.organizacao.id,
      unidadeId: unidade.id,
    };
    const configuracao = await configuracaoDoCmv(unidade.id);
    const semana = semanaDe(agora, configuracao.calendario);
    const [painel, movimentos] = await Promise.all([
      painelDoCmv(escopo, agora),
      db.movimentoEstoque.findMany({
        where: {
          unidadeId: unidade.id,
          ocorridoEm: { gte: semana.inicio, lt: semana.fim },
          tipo: { in: ["PERDA", "QUEBRA", "AJUSTE"] },
        },
        select: {
          tipo: true,
          quantidade: true,
          custoUnitario: true,
          motivo: true,
        },
      }),
    ]);

    let perdas = 0;
    let registros = 0;
    const divergencias = { faltas: 0, sobras: 0 };
    for (const m of movimentos) {
      const valor = valorDaQuantidade(
        emMilesimos(m.quantidade),
        emCustoExato(m.custoUnitario),
      );
      if (m.tipo === "AJUSTE") {
        if (m.motivo?.startsWith("Sobrou")) divergencias.sobras += valor;
        else divergencias.faltas += valor;
      } else {
        perdas += valor;
        // O estorno de uma perda é um movimento negativo: anula o valor, e
        // não conta como um registro a mais.
        if (valor > 0) registros += 1;
        else if (valor < 0) registros -= 1;
      }
    }

    dinheiro = {
      valorEmEstoque: Math.round((despensa.valorTotal ?? 0) * 100),
      itensForaDoValor: despensa.semSaldo,
      perdasDaSemana: perdas,
      perdasRegistros: registros,
      divergenciasDaSemana: divergencias,
      cmvDoMes: painel.mesAtual,
      cmvDaSemana: painel.semanaAnterior,
    };
  }

  const repor = despensa.itens.filter((i) => i.situacao === "repor");

  return {
    contagens: pendentes.map((c) => ({
      id: c.id,
      titulo:
        c.descricao ||
        (c.local ? `Contagem · ${c.local.nome}` : "Contagem da loja"),
      local: c.local?.nome ?? null,
      status: c.status as ContagemPendente["status"],
      contados: c.itens.filter(
        (i) => i.quantidade !== null || i.marcacao === "NAO_LOCALIZADO",
      ).length,
      itens: c.itens.length,
      referencia: c.referencia.toISOString(),
      minha:
        c.responsavelId === contexto.usuario.id ||
        (c.responsavelId === null && c.abertaPorId === contexto.usuario.id),
    })),
    rotinas: rotinas
      .filter(
        (r) =>
          (r.status === "aguardando" || r.status === "atrasada") &&
          !r.contagemAbertaId,
      )
      .map((r) => ({
        id: r.id,
        nome: r.nome,
        local: r.local?.nome ?? null,
        status: r.status as "aguardando" | "atrasada",
        horario: r.horario,
      })),
    ultimaContagem: ultima
      ? {
          referencia: ultima.referencia.toISOString(),
          local: ultima.local?.nome ?? null,
        }
      : null,
    aRepor: {
      total: repor.length,
      itens: repor.slice(0, 6).map((i) => ({
        nome: i.nome,
        disponivel:
          i.disponivel === null
            ? null
            : `${i.disponivel.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${sigla(i.unidade)}`,
        minimo: `${(i.minimo ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${sigla(i.unidade)}`,
      })),
    },
    nuncaContados: despensa.semSaldo,
    validades,
    lembretes,
    dinheiro,
  };
}
