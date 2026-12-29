import { randomUUID } from "node:crypto";
import type { Prisma, SaiposVinculo } from "@prisma/client";
import { DIAS_FUTUROS } from "@/lib/cobertura-lancamentos";
import { db } from "@/server/db";
import {
  SaiposClient,
  SaiposError,
  type Period,
  type SaiposCompleteSale,
  type SaiposFinancialEntry,
} from "./client";
import { normalizarVenda } from "./normalizar";
import {
  diasDeRevisao,
  dividirPeriodos,
  normalizarComplemento,
  normalizarLancamento,
  recuarCobertura,
} from "./relatorios";
import { gravarDetalhes } from "./sincronizar-detalhes";
import { gravarVendas } from "./gravar-vendas";
import { diaDeslocado, horarioBrasilia } from "./tempo";

const INTERVALO_MS = 30 * 60000;
const CONCESSAO_MS = 20 * 60000;
/** Períodos históricos por rodada: a carga avança sem ocupar o relógio todo. */
const HISTORICOS_POR_RODADA = 4;
const TENTATIVAS_AUTOMATICAS = 3;
const LOTE = 200;

type Escopo = { organizacaoId: string; unidadeId: string };
type Tipo = "VENDAS" | "FINANCEIRO";

const mensagemDe = (erro: unknown) =>
  erro instanceof SaiposError
    ? erro.message
    : "Falha ao gravar o período; nada foi marcado como concluído.";
/** Insistir não resolve: exige ação humana ou espera imposta pela Saipos. */
const interrompeRodada = (erro: unknown) =>
  erro instanceof SaiposError &&
  [
    "configuration",
    "unauthorized",
    "forbidden",
    "rate_limit",
    "provider_unavailable",
    "lease",
  ].includes(erro.kind);

/** Venda, complemento e pagamentos da mesma versão, na mesma transação. */
export async function gravarVendasCompletas(
  tx: Prisma.TransactionClient,
  vinculo: Escopo & { lojaSaiposId: number },
  vendas: SaiposCompleteSale[],
) {
  const registros = vendas.map((v) => normalizarVenda(v, vinculo.lojaSaiposId));
  await gravarVendas(tx, vinculo, registros);
  const gravadas = new Map(
    (
      await tx.saiposVenda.findMany({
        where: {
          organizacaoId: vinculo.organizacaoId,
          unidadeId: vinculo.unidadeId,
          vendaExternaId: { in: registros.map((r) => r.vendaExternaId) },
        },
        select: {
          id: true,
          vendaExternaId: true,
          complemento: { select: { id: true, versaoSaiposEm: true } },
        },
      })
    ).map((v) => [v.vendaExternaId, v]),
  );
  for (const [i, venda] of vendas.entries()) {
    const { vendaExternaId, alteradaNoSaiposEm } = registros[i];
    const gravada = gravadas.get(vendaExternaId);
    if (!gravada) throw new Error("Venda ausente após a gravação.");
    if (
      gravada.complemento &&
      gravada.complemento.versaoSaiposEm > alteradaNoSaiposEm
    )
      continue;
    const { complemento, pagamentos, transacoes } =
      normalizarComplemento(venda);
    // Substituir as linhas, em vez de somar, é o que impede pagamento em dobro.
    if (gravada.complemento) {
      const complementoId = gravada.complemento.id;
      await tx.saiposPagamento.deleteMany({ where: { complementoId } });
      await tx.saiposTransacao.deleteMany({ where: { complementoId } });
    }
    const dados = {
      ...complemento,
      versaoSaiposEm: alteradaNoSaiposEm,
      pagamentos: { create: pagamentos },
      transacoes: { create: transacoes },
    };
    await tx.saiposVendaComplemento.upsert({
      where: {
        unidadeId_vendaId: {
          unidadeId: vinculo.unidadeId,
          vendaId: gravada.id,
        },
      },
      create: {
        ...dados,
        organizacaoId: vinculo.organizacaoId,
        unidadeId: vinculo.unidadeId,
        vendaId: gravada.id,
      },
      update: dados,
    });
  }
}

export async function gravarLancamentos(
  tx: Prisma.TransactionClient,
  vinculo: Escopo & { lojaSaiposId: number },
  registros: SaiposFinancialEntry[],
) {
  for (const registro of registros) {
    const dados = normalizarLancamento(registro, vinculo.lojaSaiposId);
    const chave = {
      organizacaoId: vinculo.organizacaoId,
      unidadeId: vinculo.unidadeId,
      lancamentoExternoId: dados.lancamentoExternoId,
    };
    const anterior = await tx.saiposLancamento.findUnique({
      where: { organizacaoId_unidadeId_lancamentoExternoId: chave },
      select: { versaoSaiposEm: true },
    });
    if (anterior && anterior.versaoSaiposEm > dados.versaoSaiposEm) continue;
    await tx.saiposLancamento.upsert({
      where: { organizacaoId_unidadeId_lancamentoExternoId: chave },
      create: { ...chave, ...dados },
      update: dados,
    });
  }
}

/** Enfileira o histórico. Repetir o pedido não duplica nem refaz concluídos. */
export async function solicitarHistorico(
  escopo: Escopo,
  de: string,
  usuarioId: string,
  agora = new Date(),
) {
  const hoje = horarioBrasilia(agora).slice(0, 10);
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(de) ||
    diaDeslocado(de, 0) !== de ||
    de >= hoje
  )
    throw new SaiposError(
      "period",
      "Informe uma data inicial anterior a hoje.",
    );
  return db.$transaction(async (tx) => {
    const vinculo = await tx.saiposVinculo.findFirst({
      where: { ...escopo, habilitado: true, excluidoEm: null },
    });
    if (!vinculo)
      throw new SaiposError("store", "Não há vínculo Saipos ativo.");
    let criados = 0;
    for (const tipo of ["VENDAS", "FINANCEIRO"] as const) {
      // Dias já enfileirados ficam de fora: não há período sobreposto.
      const existentes = await tx.saiposPeriodo.findMany({
        where: { ...escopo, tipo, origem: "HISTORICO" },
        orderBy: { de: "asc" },
      });
      let inicio = de;
      const lacunas: { de: string; ate: string }[] = [];
      for (const p of existentes) {
        if (p.ate < inicio) continue;
        if (p.de > inicio)
          lacunas.push({ de: inicio, ate: diaDeslocado(p.de, -1) });
        inicio = diaDeslocado(p.ate, 1);
      }
      const ontem = diaDeslocado(hoje, -1);
      if (inicio <= ontem) lacunas.push({ de: inicio, ate: ontem });
      const novos = lacunas.flatMap((l) => dividirPeriodos(l.de, l.ate));
      criados += (
        await tx.saiposPeriodo.createMany({
          data: novos.map((p) => ({
            ...escopo,
            ...p,
            tipo,
            origem: "HISTORICO",
          })),
          skipDuplicates: true,
        })
      ).count;
    }
    await tx.auditoria.create({
      data: {
        ...escopo,
        usuarioId,
        entidade: "SaiposPeriodo",
        entidadeId: vinculo.id,
        acao: "CRIOU",
        valoresDepois: { historicoDesde: de, periodos: criados },
      },
    });
    return criados;
  });
}

/** Volta um período para a fila. O que já foi gravado é atualizado, não somado. */
export async function reprocessarPeriodo(
  escopo: Escopo,
  id: string,
  usuarioId: string,
) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.saiposPeriodo.updateMany({
      where: {
        ...escopo,
        id,
        origem: "HISTORICO",
        estado: { in: ["CONCLUIDO", "INCOMPLETO", "ERRO"] },
      },
      data: { estado: "PENDENTE", execucoes: 0, mensagem: null },
    });
    if (count)
      await tx.auditoria.create({
        data: {
          ...escopo,
          usuarioId,
          entidade: "SaiposPeriodo",
          entidadeId: id,
          acao: "ALTEROU",
          valoresDepois: { reprocessamento: true },
        },
      });
    return count > 0;
  });
}

async function comConcessao(
  vinculoId: string,
  dono: string,
  gravar: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  await db.$transaction(
    async (tx) => {
      const { count } = await tx.saiposVinculo.updateMany({
        where: {
          id: vinculoId,
          relatoriosDono: dono,
          relatoriosAte: { gt: new Date() },
        },
        data: { relatoriosAte: new Date(Date.now() + CONCESSAO_MS) },
      });
      if (!count)
        throw new SaiposError(
          "lease",
          "Execução perdeu sua concessão; nenhuma gravação aplicada.",
        );
      await gravar(tx);
    },
    { maxWait: 10000, timeout: 120000 },
  );
}

/** Lotes curtos e idempotentes: repetir após uma queda não duplica nada. */
async function gravarEmLotes<T>(
  vinculoId: string,
  dono: string,
  linhas: T[],
  gravar: (tx: Prisma.TransactionClient, lote: T[]) => Promise<void>,
) {
  for (let i = 0; i < linhas.length; i += LOTE)
    await comConcessao(vinculoId, dono, (tx) =>
      gravar(tx, linhas.slice(i, i + LOTE)),
    );
}

async function importar(
  vinculo: SaiposVinculo,
  dono: string,
  cliente: SaiposClient,
  tipo: Tipo,
  consultas: Period[],
  detalhes: boolean,
) {
  const loja = vinculo.lojaSaiposId;
  if (tipo === "FINANCEIRO") {
    const registros = new Map<number, SaiposFinancialEntry>();
    for (const p of consultas)
      for (const r of await cliente.financialEntries(p, loja)) {
        const anterior = registros.get(r.id_store_fin_transaction);
        if (!anterior || r.updated_at >= anterior.updated_at)
          registros.set(r.id_store_fin_transaction, r);
      }
    await gravarEmLotes(vinculo.id, dono, [...registros.values()], (tx, lote) =>
      gravarLancamentos(tx, vinculo, lote),
    );
    return registros.size;
  }
  const vendas = new Map<number, SaiposCompleteSale>();
  for (const p of consultas)
    for (const v of await cliente.completeSales(p, loja)) {
      const anterior = vendas.get(v.id_sale);
      if (!anterior || v.updated_at >= anterior.updated_at)
        vendas.set(v.id_sale, v);
    }
  await gravarEmLotes(vinculo.id, dono, [...vendas.values()], (tx, lote) =>
    gravarVendasCompletas(tx, vinculo, lote),
  );
  if (detalhes && vendas.size)
    for (const p of consultas) {
      const itens = await cliente.items(p, loja);
      await gravarEmLotes(vinculo.id, dono, itens, (tx, lote) =>
        gravarDetalhes(tx, vinculo, lote, [], new Date()),
      );
      const historicos = await cliente.histories(p, loja);
      await gravarEmLotes(vinculo.id, dono, historicos, (tx, lote) =>
        gravarDetalhes(tx, vinculo, [], lote, new Date()),
      );
    }
  return vendas.size;
}

export async function sincronizarRelatorios(
  vinculoId: string,
  cliente?: SaiposClient,
  agora = new Date(),
) {
  const dono = randomUUID();
  const vinculoAtivo = {
    id: vinculoId,
    habilitado: true,
    excluidoEm: null,
    // A carga principal valida loja e acesso antes desta rotina começar.
    cursor: { not: null },
    unidade: {
      ativa: true,
      excluidoEm: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
  };
  const { count } = await db.saiposVinculo.updateMany({
    where: {
      ...vinculoAtivo,
      AND: [
        {
          OR: [{ relatoriosAte: null }, { relatoriosAte: { lt: new Date() } }],
        },
        {
          OR: [
            { relatoriosPausaAte: null },
            { relatoriosPausaAte: { lte: agora } },
          ],
        },
      ],
    },
    data: {
      relatoriosDono: dono,
      relatoriosAte: new Date(Date.now() + CONCESSAO_MS),
    },
  });
  if (!count) return { ignorada: true };
  try {
    const vinculo = await db.saiposVinculo.findUniqueOrThrow({
      where: { id: vinculoId },
    });
    const escopo = {
      organizacaoId: vinculo.organizacaoId,
      unidadeId: vinculo.unidadeId,
    };
    // Quem estava EXECUTANDO sem concessão caiu no meio: volta para a fila.
    await db.saiposPeriodo.updateMany({
      where: { ...escopo, estado: "EXECUTANDO" },
      data: {
        estado: "ERRO",
        mensagem: "Execução interrompida; será retomada do início do período.",
      },
    });
    const recente =
      !vinculo.relatoriosTentativaEm ||
      agora.getTime() - vinculo.relatoriosTentativaEm.getTime() >= INTERVALO_MS;
    const fila = await db.saiposPeriodo.findMany({
      where: {
        ...escopo,
        origem: "HISTORICO",
        OR: [
          { estado: "PENDENTE" },
          {
            estado: "ERRO",
            execucoes: { lt: TENTATIVAS_AUTOMATICAS },
            atualizadoEm: { lt: new Date(agora.getTime() - INTERVALO_MS) },
          },
        ],
      },
      orderBy: [{ ate: "desc" }, { tipo: "desc" }],
      take: HISTORICOS_POR_RODADA,
    });
    if (!recente && !fila.length) return { ignorada: true };
    cliente ??= new SaiposClient();
    // Sem consumir a vez: a próxima rodada do relógio verifica de novo.
    if (cliente.emPausa()) return { ignorada: true };

    if (recente) {
      const seguir = await rodadaRecente(vinculo, dono, cliente, agora);
      if (!seguir) return { ignorada: false };
    }
    for (const periodo of fila) {
      const seguir = await executarPeriodo(
        vinculo,
        dono,
        periodo.id,
        async () => {
          const quantidade = await importar(
            vinculo,
            dono,
            cliente!,
            periodo.tipo as Tipo,
            [
              {
                start: `${periodo.de}T00:00:00`,
                end: `${periodo.ate}T23:59:59`,
                column: periodo.tipo === "VENDAS" ? "shift_date" : "date",
              },
            ],
            process.env.SAIPOS_DETAILS_ENABLED === "true",
          );
          return {
            quantidade,
            // 200 vazio também é a resposta de uma conta sem acesso.
            vazio: periodo.tipo === "VENDAS" && quantidade === 0,
          };
        },
      );
      if (!seguir) break;
    }
    await estenderCobertura(vinculo.id, escopo);
    return { ignorada: false };
  } finally {
    await db.saiposVinculo.updateMany({
      where: { id: vinculoId, relatoriosDono: dono },
      data: { relatoriosDono: null, relatoriosAte: null },
    });
  }
}

async function rodadaRecente(
  vinculo: SaiposVinculo,
  dono: string,
  cliente: SaiposClient,
  agora: Date,
) {
  const agoraLocal = horarioBrasilia(agora),
    hoje = agoraLocal.slice(0, 10),
    de = diaDeslocado(hoje, -diasDeRevisao());
  await db.saiposVinculo.updateMany({
    where: { id: vinculo.id, relatoriosDono: dono },
    data: { relatoriosTentativaEm: agora },
  });
  // Alterações por updated_at pegam vendas antigas corrigidas agora; a releitura
  // dos últimos turnos cobre o atraso D+1 documentado pela Saipos.
  const alteracoes: Period = {
    start: `${diaDeslocado((vinculo.relatoriosCursor ?? agoraLocal).slice(0, 10), -2)}T00:00:00`,
    end: agoraLocal,
    column: "updated_at",
  };
  // Uma vez por dia, lê também os vencimentos futuros: uma conta criada há meses
  // não aparece em updated_at. O cursor só anda se esta leitura terminar.
  const lerFuturo = (vinculo.relatoriosCursor ?? "").slice(0, 10) < hoje;
  let todas = true;
  for (const tipo of ["VENDAS", "FINANCEIRO"] as const) {
    const chave = {
      organizacaoId: vinculo.organizacaoId,
      unidadeId: vinculo.unidadeId,
      tipo,
      origem: "RECENTE",
      de,
      ate: hoje,
    };
    const { id } = await db.saiposPeriodo.upsert({
      where: { organizacaoId_unidadeId_tipo_origem_de_ate: chave },
      create: chave,
      update: {},
    });
    let concluiu = false;
    const seguir = await executarPeriodo(vinculo, dono, id, async () => {
      const quantidade = await importar(
        vinculo,
        dono,
        cliente,
        tipo,
        [
          alteracoes,
          {
            start: `${de}T00:00:00`,
            end:
              tipo === "FINANCEIRO" && lerFuturo
                ? `${diaDeslocado(hoje, DIAS_FUTUROS)}T23:59:59`
                : agoraLocal,
            column: tipo === "VENDAS" ? "shift_date" : "date",
          },
        ],
        false,
      );
      concluiu = true;
      return { quantidade, vazio: false };
    });
    todas &&= concluiu;
    if (!seguir) return false;
  }
  // O cursor só anda quando vendas E financeiro terminaram.
  if (todas)
    await db.saiposVinculo.updateMany({
      where: { id: vinculo.id, relatoriosDono: dono },
      data: { relatoriosCursor: agoraLocal, relatoriosSucessoEm: new Date() },
    });
  return true;
}

/** Devolve `false` quando a rodada inteira deve parar. */
async function executarPeriodo(
  vinculo: SaiposVinculo,
  dono: string,
  id: string,
  trabalho: () => Promise<{ quantidade: number; vazio: boolean }>,
) {
  await db.saiposPeriodo.update({
    where: { id },
    data: {
      estado: "EXECUTANDO",
      iniciadoEm: new Date(),
      execucoes: { increment: 1 },
      mensagem: null,
    },
  });
  try {
    const { quantidade, vazio } = await trabalho();
    await comConcessao(vinculo.id, dono, async (tx) => {
      await tx.saiposPeriodo.update({
        where: { id },
        data: {
          estado: vazio ? "INCOMPLETO" : "CONCLUIDO",
          quantidade,
          concluidoEm: vazio ? null : new Date(),
          mensagem: vazio
            ? "A Saipos respondeu sem vendas. Pode não haver movimento ou o acesso pode não cobrir estas datas."
            : null,
        },
      });
    });
    return true;
  } catch (erro) {
    const interrompe = interrompeRodada(erro);
    await db.saiposPeriodo.update({
      where: { id },
      data: {
        estado: "ERRO",
        mensagem: mensagemDe(erro),
        // Falha de acesso ou de limite não é culpa do período: não gasta tentativa.
        ...(interrompe ? { execucoes: { decrement: 1 } } : {}),
      },
    });
    if (interrompe)
      await db.saiposVinculo.updateMany({
        where: { id: vinculo.id, relatoriosDono: dono },
        data: { relatoriosPausaAte: new Date(Date.now() + INTERVALO_MS) },
      });
    return !interrompe;
  }
}

async function estenderCobertura(vinculoId: string, escopo: Escopo) {
  const [vinculo, concluidos] = await Promise.all([
    db.saiposVinculo.findUniqueOrThrow({ where: { id: vinculoId } }),
    db.saiposPeriodo.findMany({
      where: {
        ...escopo,
        tipo: "VENDAS",
        origem: "HISTORICO",
        estado: "CONCLUIDO",
      },
      select: { de: true, ate: true },
    }),
  ]);
  if (!vinculo.coberturaDesde) return;
  const nova = recuarCobertura(vinculo.coberturaDesde, concluidos);
  if (nova < vinculo.coberturaDesde)
    await db.saiposVinculo.updateMany({
      where: { id: vinculoId, coberturaDesde: vinculo.coberturaDesde },
      data: { coberturaDesde: nova },
    });
}
