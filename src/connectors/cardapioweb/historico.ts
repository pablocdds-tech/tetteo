import { db } from "@/server/db";
import { acessoDoRecebimentoCw, type AcessoCw } from "./acesso";
import { conferirConcessaoCw, type ConcessaoCw } from "./concessao";
import { ErroCw } from "./config";
import { lerConfiguracaoCw } from "./configuracao";
import type { EscopoCw } from "./seguranca";

const DIA = 86_400_000;

/** Limites oficiais do histórico: até 6 meses por consulta, início até 3 anos atrás. */
export function validarPeriodoCw(inicio: Date, fim: Date, agora = new Date()) {
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()))
    throw new ErroCw("periodo", "Informe as duas datas do período.");
  if (fim <= inicio)
    throw new ErroCw("periodo", "A data final precisa ser depois da inicial.");
  if (fim.getTime() - inicio.getTime() > 183 * DIA)
    throw new ErroCw("periodo", "O período pode ter no máximo 6 meses.");
  if (inicio.getTime() < agora.getTime() - 3 * 365 * DIA)
    throw new ErroCw("periodo", "O início pode voltar no máximo 3 anos.");
  if (inicio > agora)
    throw new ErroCw("periodo", "O período não pode começar no futuro.");
}

async function recebimentoDaUnidade(scope: EscopoCw, id: string) {
  const row = await db.cardapioWebRecebimento.findFirst({
    where: {
      id,
      organizacaoId: scope.organizacaoId,
      unidadeId: scope.unidadeId,
      ativo: true,
    },
  });
  if (!row)
    throw new ErroCw("vinculo", "Conexão não encontrada nesta unidade.");
  const config = await lerConfiguracaoCw(db, scope, row.ambiente);
  if (!config.efetivas.importarHistorico)
    throw new ErroCw(
      "historico",
      "A importação de histórico está desligada nas configurações.",
    );
  return row;
}

/** Prévia: uma consulta à primeira página, sem gravar nada. */
export async function previaHistoricoCw(
  scope: EscopoCw,
  recebimentoId: string,
  inicio: Date,
  fim: Date,
) {
  validarPeriodoCw(inicio, fim);
  const row = await recebimentoDaUnidade(scope, recebimentoId);
  const acesso = await acessoDoRecebimentoCw(row);
  const pagina = await acesso.client.historico(acesso.token, inicio, fim, 1);
  const existentes = await db.cardapioWebPedido.count({
    where: {
      recebimentoId: row.id,
      orderId: { in: pagina.orders.map((o) => o.id) },
    },
  });
  const porStatus: Record<string, number> = {};
  for (const o of pagina.orders)
    porStatus[o.status] = (porStatus[o.status] ?? 0) + 1;
  return {
    totalPedidos: pagina.pagination.total_orders,
    totalPaginas: pagina.pagination.total_pages,
    amostra: pagina.orders.length,
    amostraJaImportados: existentes,
    amostraPorStatus: porStatus,
  };
}

export async function iniciarImportacaoCw(
  scope: EscopoCw,
  recebimentoId: string,
  inicio: Date,
  fim: Date,
) {
  validarPeriodoCw(inicio, fim);
  const row = await recebimentoDaUnidade(scope, recebimentoId);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cw-historico:${row.id}`}, 0))`;
    if (
      await tx.cardapioWebImportacao.findFirst({
        where: {
          recebimentoId: row.id,
          estado: { in: ["EXECUTANDO", "PAUSADA"] },
        },
      })
    )
      throw new ErroCw(
        "historico",
        "Já existe uma importação em andamento. Conclua ou cancele antes de iniciar outra.",
      );
    const criada = await tx.cardapioWebImportacao.create({
      data: {
        organizacaoId: row.organizacaoId,
        unidadeId: row.unidadeId,
        recebimentoId: row.id,
        inicio,
        fim,
        solicitadoPorId: scope.usuarioId,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebImportacao",
        entidadeId: criada.id,
        acao: "CRIOU",
        valoresDepois: { inicio: inicio.toISOString(), fim: fim.toISOString() },
      },
    });
    return criada.id;
  });
}

const TRANSICOES: Record<string, { de: string[]; para: string }> = {
  pausar: { de: ["EXECUTANDO"], para: "PAUSADA" },
  retomar: { de: ["PAUSADA", "FALHOU"], para: "EXECUTANDO" },
  cancelar: { de: ["EXECUTANDO", "PAUSADA", "FALHOU"], para: "CANCELADA" },
  // Repetir relê o período inteiro; pedidos já gravados não são duplicados.
  repetir: { de: ["CONCLUIDA", "CANCELADA", "FALHOU"], para: "EXECUTANDO" },
};

export async function alterarImportacaoCw(
  scope: EscopoCw,
  id: string,
  acao: string,
) {
  const regra = TRANSICOES[acao];
  if (!regra) throw new ErroCw("historico", "Ação inválida.");
  await db.$transaction(async (tx) => {
    const salva = await tx.cardapioWebImportacao.updateMany({
      where: {
        id,
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        estado: { in: regra.de },
      },
      data: {
        estado: regra.para,
        ultimoErro: null,
        ...(acao === "repetir"
          ? {
              proximaPagina: 1,
              lidos: 0,
              novos: 0,
              existentes: 0,
              concluidaEm: null,
            }
          : {}),
      },
    });
    if (salva.count !== 1)
      throw new ErroCw(
        "historico",
        "A importação não está em um estado que permita isso.",
      );
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebImportacao",
        entidadeId: id,
        acao: "ALTEROU",
        valoresDepois: { estado: regra.para },
      },
    });
  });
}

/**
 * Lê uma página do histórico por passagem. Cada pedido novo vira um evento
 * "HISTORICO" na fila de entrada; o processamento desses eventos grava o
 * registro gerencial e nunca publica no PDV (sem cartão, impressão, cozinha,
 * estoque ou financeiro). A página só avança depois de gravada.
 */
export async function processarImportacaoCw(
  row: ConcessaoCw,
  acesso: AcessoCw,
) {
  const imp = await db.cardapioWebImportacao.findFirst({
    where: { recebimentoId: row.id, estado: "EXECUTANDO" },
    orderBy: { criadoEm: "asc" },
  });
  if (!imp) return;
  let pagina;
  try {
    pagina = await acesso.client.historico(
      acesso.token,
      imp.inicio,
      imp.fim,
      imp.proximaPagina,
    );
  } catch (erro) {
    // Limite do histórico (5 por minuto) é esperado: a próxima passagem continua.
    if (erro instanceof ErroCw && erro.codigo === "limite") return;
    const codigo = erro instanceof ErroCw ? erro.codigo : "interno";
    await db.cardapioWebImportacao.update({
      where: { id: imp.id },
      data: {
        ultimoErro: codigo,
        ...(["reconectar", "escopo", "contrato"].includes(codigo)
          ? { estado: "FALHOU" }
          : {}),
      },
    });
    if (codigo === "reconectar") throw erro;
    return;
  }
  await db
    .$transaction(
      async (tx) => {
        await conferirConcessaoCw(tx, row);
        const ids = pagina.orders.map((o) => o.id);
        const conhecidos = new Set(
          (
            await tx.cardapioWebPedido.findMany({
              where: { recebimentoId: row.id, orderId: { in: ids } },
              select: { orderId: true },
            })
          ).map((p) => p.orderId),
        );
        const novos = pagina.orders.filter((o) => !conhecidos.has(o.id));
        if (novos.length)
          await tx.cardapioWebEvento.createMany({
            skipDuplicates: true,
            data: novos.map((o) => ({
              organizacaoId: row.organizacaoId,
              unidadeId: row.unidadeId,
              recebimentoId: row.id,
              eventId: `hist:${o.id}`,
              origem: "HISTORICO",
              tipo: "HISTORICO",
              orderId: o.id,
              statusInformado: o.status,
              ocorridoEm: new Date(o.updated_at),
            })),
          });
        const fim =
          imp.proximaPagina >= pagina.pagination.total_pages ||
          pagina.orders.length === 0;
        const salva = await tx.cardapioWebImportacao.updateMany({
          where: {
            id: imp.id,
            estado: "EXECUTANDO",
            proximaPagina: imp.proximaPagina,
          },
          data: {
            proximaPagina: { increment: 1 },
            totalPaginas: pagina.pagination.total_pages,
            totalPedidos: pagina.pagination.total_orders,
            lidos: { increment: pagina.orders.length },
            novos: { increment: novos.length },
            existentes: { increment: pagina.orders.length - novos.length },
            ultimoErro: null,
            ...(fim ? { estado: "CONCLUIDA", concluidaEm: new Date() } : {}),
          },
        });
        // Pausada ou cancelada durante a leitura: nada desta página é gravado.
        if (salva.count !== 1)
          throw new ErroCw("concessao", "Importação alterada.");
      },
      { timeout: 10_000 },
    )
    .catch((erro) => {
      if (!(erro instanceof ErroCw) || erro.codigo !== "concessao") throw erro;
    });
}
