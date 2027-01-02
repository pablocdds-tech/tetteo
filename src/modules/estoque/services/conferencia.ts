import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import {
  emCustoExato,
  emMilesimos,
  emQuantidade,
  multiplicarPorFator,
} from "@/lib/exato";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import {
  conferir,
  type LinhaDeConferencia,
  type ResumoDaConferencia,
  type Tolerancia,
} from "../schemas/conferencia";
import { memoriaDaConversao, unidadeBase } from "../schemas/conversao";
import {
  contouAContagem,
  exigirMotivo,
  LIMITE_DO_MOTIVO,
} from "../schemas/motivo";

import { conferirUnidade, exigirUnidade } from "./contagens";
import { saldosNoCorte } from "./saldo-no-corte";
import { carregarToleranciasProprias } from "./tolerancias";

/**
 * A CONFERÊNCIA — o lado de quem aprova.
 *
 * Quem contou disse o que viu. Quem confere decide o que fazer com a
 * diferença, e tem quatro saídas — todas deixam rastro, nenhuma apaga o que
 * foi contado:
 *
 *   APROVAR            a contagem vale; a diferença vira ajuste no saldo
 *                      (`fecharContagem`, em `contagens.ts`).
 *   PEDIR RECONTAGEM   alguns itens voltam para quem contou.
 *   JUSTIFICAR         a diferença é aceita, com o porquê escrito.
 *   CORRIGIR           o número estava errado (digitou 42, era 24). O número
 *                      original fica guardado ao lado do corrigido.
 *
 * O saldo só muda na aprovação. Pedir recontagem, justificar e corrigir
 * mexem na contagem, nunca na prateleira.
 */

export type LinhaDaTela = Omit<LinhaDeConferencia, "apresentacoes"> & {
  /** "2 × Fardo c/ 12 + 5 un = 29 un". `null` quando não há o que explicar. */
  memoria: string | null;
  observacao: string | null;
  contadoPor: string | null;
  contadoEm: string | null;
  justificativa: string | null;
  motivoRecontagem: string | null;
  /** O que a pessoa contou ANTES da recontagem ou da correção. */
  originalMilesimos: number | null;
  corrigidoPor: string | null;
  /** A contagem aprovada anterior deste item, neste lugar. */
  ultimaContagem: { milesimos: number; em: string } | null;
  /** Movimentos desfeitos para chegar ao saldo do corte. */
  movimentosDepoisDoCorte: number;
};

export type Conferencia = {
  id: string;
  titulo: string;
  status: "ABERTA" | "ENVIADA" | "RECONTAGEM" | "FECHADA" | "CANCELADA";
  local: string | null;
  /** Contagem da loja inteira entra no CMV, mas não corrige prateleira. */
  ajustaPosicao: boolean;
  referencia: string;
  corte: string;
  enviadaPor: string | null;
  enviadaEm: string | null;
  aprovadaPor: string | null;
  aprovadaEm: string | null;
  tolerancia: Tolerancia;
  /** O custo unitário e o que depende dele. */
  podeVerCustos: boolean;
  /** O impacto de cada diferença em R$: quem vê custos, e quem confere. */
  podeVerValores: boolean;
  podeConferir: boolean;
  /** Quem está olhando contou algum item: aprovar vai pedir o motivo. */
  contouEAprova: boolean;
  linhas: LinhaDaTela[];
  resumo: ResumoDaConferencia;
  historico: { quando: string; quem: string | null; oQue: string }[];
};

async function nomesDe(ids: (string | null | undefined)[]) {
  const unicos = [...new Set(ids.filter((id): id is string => !!id))];
  if (unicos.length === 0) return new Map<string, string>();
  const pessoas = await db.usuario.findMany({
    where: { id: { in: unicos } },
    select: { id: true, nome: true },
  });
  return new Map(pessoas.map((p) => [p.id, p.nome]));
}

/**
 * A contagem como quem confere a vê: cada item com o esperado no corte, a
 * diferença, o impacto e os motivos para olhar — o que pede decisão primeiro.
 *
 * SÓ PARA QUEM CONFERE, ATÉ SER APROVADA. O esperado de uma contagem enviada
 * não sai daqui para quem só conta: se o gerente pedir recontagem, ela precisa
 * continuar cega. Quem contou vê o que enviou pela folha (`obterFolha`), que
 * não compara nada. Depois de aprovada não há mais o que recontar, e o
 * resultado abre para quem vê o estoque.
 *
 * O DINHEIRO tem dois níveis. Quem confere vê quanto vale cada diferença, para
 * saber por onde começar; o custo unitário segue só com `estoque.custos`. Quem
 * não tem nenhum dos dois não recebe valor nenhum.
 */
export async function obterConferencia(
  contexto: ContextoSessao,
  id: string,
): Promise<Conferencia | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const podeConferir = pode(contexto, "estoque.conferir");
  const podeVerCustos = pode(contexto, "estoque.custos");
  const podeVerValores = podeVerCustos || podeConferir;

  const contagem = await db.contagem.findFirst({
    where: { id, unidadeId: unidade.id },
    include: {
      local: { select: { nome: true } },
      itens: {
        include: {
          insumo: {
            select: {
              nome: true,
              categoria: true,
              unidadeMedida: true,
              custoMedio: true,
              embalagens: {
                where: { ativo: true },
                select: { id: true, nome: true, fator: true },
              },
            },
          },
          lancamentos: {
            orderBy: { ordem: "asc" },
            select: {
              embalagemId: true,
              rotulo: true,
              quantidade: true,
              fator: true,
            },
          },
        },
      },
    },
  });
  if (!contagem) return null;

  const fechada = contagem.status === "FECHADA";
  // Antes de ler qualquer saldo: o que não foi lido não vaza.
  if (!fechada && !podeConferir) {
    throw new SemPermissao("ver a conferência antes da aprovação");
  }
  const corte = contagem.corteEm ?? contagem.referencia;
  const insumoIds = contagem.itens.map((i) => i.insumoId);

  // Depois de aprovada, o esperado é o que ficou congelado na aprovação —
  // recalcular mostraria uma divergência diferente da que foi aplicada.
  const saldos = fechada
    ? null
    : await db.$transaction((tx) =>
        saldosNoCorte(tx, unidade.id, contagem.localId, insumoIds, corte),
      );

  const anteriores = await db.contagemItem.findMany({
    where: {
      insumoId: { in: insumoIds },
      quantidade: { not: null },
      contagem: {
        unidadeId: unidade.id,
        status: "FECHADA",
        canceladaEm: null,
        localId: contagem.localId,
        referencia: { lt: contagem.referencia },
        id: { not: contagem.id },
      },
    },
    orderBy: { contagem: { referencia: "desc" } },
    select: {
      insumoId: true,
      quantidade: true,
      contagem: { select: { referencia: true } },
    },
  });
  const ultima = new Map<string, { milesimos: number; em: string }>();
  for (const a of anteriores) {
    if (ultima.has(a.insumoId)) continue;
    ultima.set(a.insumoId, {
      milesimos: emMilesimos(a.quantidade!),
      em: a.contagem.referencia.toISOString(),
    });
  }

  const nomes = await nomesDe([
    contagem.enviadaPorId,
    contagem.fechadaPorId,
    ...contagem.itens.flatMap((i) => [i.contadoPorId, i.corrigidoPorId]),
  ]);

  const tolerancia: Tolerancia = {
    bps: contagem.toleranciaBps,
    centavos: contagem.toleranciaCentavos,
  };
  // As réguas de insumo e de categoria passam na frente da régua da contagem.
  // É a mesma leitura e a mesma função (`conferir`) que a aprovação usa.
  const proprias = await carregarToleranciasProprias(
    db,
    contexto.organizacao.id,
  );

  const { linhas, resumo } = conferir(
    contagem.itens.map((item) => ({
      insumoId: item.insumoId,
      nome: item.insumo.nome,
      categoria: item.insumo.categoria,
      unidade: item.insumo.unidadeMedida,
      esperadoMilesimos: saldos
        ? (saldos.get(item.insumoId)?.noCorte ?? null)
        : item.saldoEsperado === null
          ? null
          : emMilesimos(item.saldoEsperado),
      contadoMilesimos:
        item.quantidade === null ? null : emMilesimos(item.quantidade),
      avariadoMilesimos: item.avariado ? emMilesimos(item.avariado) : 0,
      // Aprovada: o custo congelado. Em conferência: o custo médio de agora,
      // que é o que será congelado se ela for aprovada neste instante.
      custoExato: emCustoExato(
        fechada ? item.custoUnitario : item.insumo.custoMedio,
      ),
      marcacao: item.marcacao,
      recontar: item.recontar,
      justificado: !!item.justificativa?.trim(),
      apresentacoes: [
        unidadeBase(item.insumo.unidadeMedida),
        ...item.insumo.embalagens.map((e) => ({
          id: e.id,
          rotulo: e.nome,
          fator: e.fator.toString(),
        })),
      ],
    })),
    tolerancia,
    proprias,
  );

  const itemDe = new Map(contagem.itens.map((i) => [i.insumoId, i]));

  const eventos = await db.auditoria.findMany({
    where: {
      organizacaoId: contexto.organizacao.id,
      OR: [
        { entidade: "Contagem", entidadeId: contagem.id },
        {
          entidade: "ContagemItem",
          entidadeId: { in: contagem.itens.map((i) => i.id) },
        },
      ],
    },
    orderBy: { quando: "asc" },
    select: {
      quando: true,
      usuarioId: true,
      entidade: true,
      acao: true,
      valoresDepois: true,
    },
    take: 200,
  });
  const nomesDoHistorico = await nomesDe(eventos.map((e) => e.usuarioId));

  return {
    id: contagem.id,
    titulo:
      contagem.descricao ||
      (contagem.local
        ? `Contagem · ${contagem.local.nome}`
        : "Contagem da loja"),
    status: contagem.status,
    local: contagem.local?.nome ?? null,
    ajustaPosicao: contagem.localId !== null,
    referencia: contagem.referencia.toISOString(),
    corte: corte.toISOString(),
    enviadaPor: contagem.enviadaPorId
      ? (nomes.get(contagem.enviadaPorId) ?? null)
      : null,
    enviadaEm: contagem.enviadaEm?.toISOString() ?? null,
    aprovadaPor: contagem.fechadaPorId
      ? (nomes.get(contagem.fechadaPorId) ?? null)
      : null,
    aprovadaEm: contagem.fechadaEm?.toISOString() ?? null,
    tolerancia,
    podeVerCustos,
    podeVerValores,
    podeConferir,
    contouEAprova: contouAContagem(contexto.usuario.id, contagem),
    linhas: linhas.map((linha): LinhaDaTela => {
      const item = itemDe.get(linha.insumoId)!;
      const parcelas = item.lancamentos.map((l) => ({
        apresentacaoId: l.embalagemId,
        rotulo: l.rotulo,
        milesimos: emMilesimos(l.quantidade),
      }));
      // A memória só aparece quando tem mais de uma parcela ou uma embalagem:
      // "42 kg = 42 kg" não explica nada.
      const temMemoria =
        parcelas.length > 1 ||
        (parcelas.length === 1 && parcelas[0].apresentacaoId !== null);

      // O que as parcelas somavam — pode ser diferente do número de agora, se
      // o gerente corrigiu. A memória é a da contagem ORIGINAL, e a conta usa
      // o fator CONGELADO em cada linha: se o fardo virou de 10 depois, a
      // contagem feita com o fardo de 12 continua somando 24.
      const somaDasParcelas = item.lancamentos.reduce(
        (soma, l) =>
          soma +
          multiplicarPorFator(emMilesimos(l.quantidade), emCustoExato(l.fator)),
        0,
      );

      const { apresentacoes: _apresentacoes, ...resto } = linha;
      void _apresentacoes;

      return {
        ...resto,
        custoExato: podeVerCustos ? linha.custoExato : null,
        impactoCentavos: podeVerValores ? linha.impactoCentavos : null,
        memoria: temMemoria
          ? memoriaDaConversao(parcelas, somaDasParcelas, linha.unidade)
          : null,
        observacao: item.observacao,
        contadoPor: item.contadoPorId
          ? (nomes.get(item.contadoPorId) ?? null)
          : null,
        contadoEm: item.contadoEm?.toISOString() ?? null,
        justificativa: item.justificativa,
        motivoRecontagem: item.motivoRecontagem,
        originalMilesimos:
          item.quantidadeOriginal === null
            ? null
            : emMilesimos(item.quantidadeOriginal),
        corrigidoPor: item.corrigidoPorId
          ? (nomes.get(item.corrigidoPorId) ?? null)
          : null,
        ultimaContagem: ultima.get(linha.insumoId) ?? null,
        movimentosDepoisDoCorte:
          saldos?.get(linha.insumoId)?.movimentosDepois ?? 0,
      };
    }),
    resumo: podeVerValores
      ? resumo
      : { ...resumo, valorFaltando: 0, valorSobrando: 0, liquido: 0 },
    historico: eventos.map((e) => ({
      quando: e.quando.toISOString(),
      quem: e.usuarioId ? (nomesDoHistorico.get(e.usuarioId) ?? null) : null,
      oQue: descreverEvento(e.entidade, e.acao, e.valoresDepois),
    })),
  };
}

function descreverEvento(entidade: string, acao: string, depois: unknown) {
  const d = (depois ?? {}) as Record<string, unknown>;
  if (entidade === "ContagemItem") {
    const nome = typeof d.insumo === "string" ? d.insumo : "um item";
    if (d.evento === "CORRIGIU") return `Corrigiu a quantidade de ${nome}`;
    if (d.evento === "JUSTIFICOU") return `Justificou a divergência de ${nome}`;
    return `Alterou ${nome}`;
  }
  if (acao === "CRIOU") return "Abriu a contagem";
  if (acao === "EXCLUIU") return "Cancelou a contagem";
  if (d.status === "ENVIADA") return "Enviou para conferência";
  if (d.status === "RECONTAGEM") return "Pediu recontagem";
  if (d.status === "FECHADA") {
    return typeof d.motivoDaPropriaContagem === "string"
      ? `Aprovou a própria contagem: ${d.motivoDaPropriaContagem}`
      : "Aprovou e aplicou ao estoque";
  }
  if (d.evento === "DESISTIU_DA_RECONTAGEM") return "Desistiu da recontagem";
  return "Alterou a contagem";
}

/**
 * Devolve alguns itens para quem contou.
 *
 * A contagem inteira muda para RECONTAGEM, mas só os itens pedidos voltam a
 * aceitar digitação — o resto fica exatamente como foi enviado. Pedir de novo
 * a folha inteira por causa de três itens é o jeito mais rápido de ninguém
 * mais querer contar.
 */
export async function pedirRecontagem(
  contexto: ContextoSessao,
  id: string,
  pedidos: { insumoId: string; motivo: string }[],
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("pedir recontagem");
  }
  const unidade = exigirUnidade(contexto);
  if (pedidos.length === 0) {
    throw new Error("Escolha ao menos um item para recontar.");
  }

  return transacaoSerializavel(async (tx) => {
    await conferirUnidade(tx, contexto, unidade.id);
    await tx.$queryRaw`SELECT id FROM contagem WHERE id=${id} AND "unidadeId"=${unidade.id} FOR UPDATE`;
    const contagem = await tx.contagem.findFirst({
      where: { id, unidadeId: unidade.id },
      select: { status: true, itens: { select: { id: true, insumoId: true } } },
    });
    if (!contagem) throw new Error("Contagem não encontrada.");
    if (contagem.status !== "ENVIADA" && contagem.status !== "RECONTAGEM") {
      throw new Error(
        "Só dá para pedir recontagem de uma contagem enviada para conferência.",
      );
    }

    const porInsumo = new Map(contagem.itens.map((i) => [i.insumoId, i.id]));
    for (const pedido of pedidos) {
      const itemId = porInsumo.get(pedido.insumoId);
      if (!itemId) {
        throw new Error("Um dos itens não faz parte desta contagem.");
      }
      await tx.contagemItem.update({
        where: { id: itemId },
        data: {
          recontar: true,
          motivoRecontagem:
            pedido.motivo.trim().slice(0, LIMITE_DO_MOTIVO) || null,
        },
      });
    }

    const agora = new Date();
    await tx.contagem.update({
      where: { id },
      data: {
        status: "RECONTAGEM",
        recontagemPedidaEm: agora,
        recontagemPedidaPorId: contexto.usuario.id,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "Contagem",
        entidadeId: id,
        acao: "ALTEROU",
        valoresAntes: { status: contagem.status },
        valoresDepois: { status: "RECONTAGEM", itens: pedidos.length },
      },
    });
  });
}

/** O gerente mudou de ideia: a contagem volta para a conferência como estava. */
export async function desistirDaRecontagem(
  contexto: ContextoSessao,
  id: string,
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("alterar a conferência");
  }
  const unidade = exigirUnidade(contexto);

  return transacaoSerializavel(async (tx) => {
    await conferirUnidade(tx, contexto, unidade.id);
    await tx.$queryRaw`SELECT id FROM contagem WHERE id=${id} AND "unidadeId"=${unidade.id} FOR UPDATE`;
    const contagem = await tx.contagem.findFirst({
      where: { id, unidadeId: unidade.id },
      select: { status: true },
    });
    if (!contagem) throw new Error("Contagem não encontrada.");
    if (contagem.status !== "RECONTAGEM") return;

    await tx.contagemItem.updateMany({
      where: { contagemId: id, recontar: true },
      data: { recontar: false },
    });
    await tx.contagem.update({ where: { id }, data: { status: "ENVIADA" } });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "Contagem",
        entidadeId: id,
        acao: "ALTEROU",
        valoresAntes: { status: "RECONTAGEM" },
        valoresDepois: { status: "ENVIADA", evento: "DESISTIU_DA_RECONTAGEM" },
      },
    });
  });
}

async function itemEmConferencia(
  tx: Parameters<Parameters<typeof transacaoSerializavel>[0]>[0],
  contexto: ContextoSessao,
  unidadeId: string,
  contagemId: string,
  insumoId: string,
) {
  await conferirUnidade(tx, contexto, unidadeId);
  await tx.$queryRaw`SELECT id FROM contagem WHERE id=${contagemId} AND "unidadeId"=${unidadeId} FOR UPDATE`;
  const contagem = await tx.contagem.findFirst({
    where: { id: contagemId, unidadeId },
    select: { status: true },
  });
  if (!contagem) throw new Error("Contagem não encontrada.");
  if (contagem.status !== "ENVIADA") {
    throw new Error(
      contagem.status === "FECHADA"
        ? "Esta contagem já foi aprovada e não muda mais."
        : "Só uma contagem enviada para conferência pode ser alterada aqui.",
    );
  }
  const item = await tx.contagemItem.findFirst({
    where: { contagemId, insumoId },
    include: { insumo: { select: { nome: true } } },
  });
  if (!item) throw new Error("Este insumo não faz parte desta contagem.");
  return item;
}

/**
 * Aceita a divergência de um item, com o porquê.
 *
 * Não muda número nenhum. É o registro de que alguém viu a diferença e
 * decidiu que ela é o que é — e é o que libera a aprovação quando o item
 * estourou a tolerância. Texto vazio retira a justificativa.
 */
export async function justificarItem(
  contexto: ContextoSessao,
  contagemId: string,
  insumoId: string,
  justificativa: string,
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("justificar divergências");
  }
  const unidade = exigirUnidade(contexto);
  const texto = justificativa.trim()
    ? exigirMotivo(justificativa, "a justificativa")
    : null;

  return transacaoSerializavel(async (tx) => {
    const item = await itemEmConferencia(
      tx,
      contexto,
      unidade.id,
      contagemId,
      insumoId,
    );
    await tx.contagemItem.update({
      where: { id: item.id },
      data: { justificativa: texto },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "ContagemItem",
        entidadeId: item.id,
        acao: "ALTEROU",
        valoresAntes: { justificativa: item.justificativa },
        valoresDepois: {
          evento: "JUSTIFICOU",
          insumo: item.insumo.nome,
          justificativa: texto,
        },
      },
    });
  });
}

/**
 * Corrige um erro de lançamento: digitou 42, era 24.
 *
 * Exige o porquê, e GUARDA o número original. Corrigir sem guardar apagaria a
 * única informação que permite, depois, perguntar por que aquele número
 * mudou — e quem mudou.
 */
export async function corrigirItem(
  contexto: ContextoSessao,
  contagemId: string,
  insumoId: string,
  milesimos: number,
  justificativa: string,
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("corrigir contagens");
  }
  const unidade = exigirUnidade(contexto);
  if (!Number.isInteger(milesimos) || milesimos < 0) {
    throw new Error("Quantidade inválida.");
  }
  const texto = exigirMotivo(
    justificativa,
    "por que o número está sendo corrigido",
  );

  return transacaoSerializavel(async (tx) => {
    const item = await itemEmConferencia(
      tx,
      contexto,
      unidade.id,
      contagemId,
      insumoId,
    );
    const agora = new Date();
    await tx.contagemItem.update({
      where: { id: item.id },
      data: {
        quantidade: emQuantidade(milesimos),
        // Só a PRIMEIRA vez guarda o original: corrigir duas vezes não pode
        // trocar a contagem de quem contou pela primeira correção.
        ...(item.quantidadeOriginal === null && item.quantidade !== null
          ? { quantidadeOriginal: item.quantidade }
          : {}),
        marcacao: null,
        justificativa: texto,
        corrigidoPorId: contexto.usuario.id,
        corrigidoEm: agora,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "ContagemItem",
        entidadeId: item.id,
        acao: "ALTEROU",
        valoresAntes: {
          quantidade: item.quantidade?.toString() ?? null,
          marcacao: item.marcacao,
        },
        valoresDepois: {
          evento: "CORRIGIU",
          insumo: item.insumo.nome,
          quantidade: emQuantidade(milesimos),
          justificativa: texto,
        },
      },
    });
  });
}
