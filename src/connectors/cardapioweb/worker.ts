import { randomUUID } from "node:crypto";
import type { CardapioWebEvento } from "@prisma/client";
import { db } from "@/server/db";
import { publicarPedidoRecebido } from "@/server/pedidos-recebidos";
import { acessoDoRecebimentoCw, type AcessoCw } from "./acesso";
import { conferirConcessaoCw, type ConcessaoCw } from "./concessao";
import { ErroCw } from "./config";
import { lerConfiguracaoCw } from "./configuracao";
import { abrirDivergenciaCw } from "./divergencias";
import { resumoGerencialCw } from "./gerencial";
import { processarImportacaoCw } from "./historico";
import type { CapacidadesCw } from "./modos";
import { normalizarPedidoRecebidoCw } from "./pedido-recebido";
import { auditarRecebimentoCw } from "./recebimento";
import { processarSaidaCw, sincronizarStatusCw } from "./saida";
import { hashCw } from "./seguranca";
import { regrideCw, statusConhecidoCw } from "./status";
import { esperaCw, pausaDoDisjuntorCw } from "./tentativas";

const HORA = 3_600_000;
/** Códigos que interrompem a passagem inteira, e não só o evento. */
const INTERROMPEM = ["concessao", "reconectar", "identidade", "limite"];

async function processarEvento(
  row: ConcessaoCw,
  acesso: AcessoCw,
  pode: CapacidadesCw,
  evento: CardapioWebEvento,
) {
  const id = row.id;
  const historico = evento.origem === "HISTORICO";
  const pedido = await acesso.client.pedido(acesso.token, evento.orderId);
  if (pedido.merchant_id !== row.merchantId || pedido.id !== evento.orderId)
    throw new ErroCw(
      "identidade",
      "A identidade do pedido não corresponde à loja vinculada.",
    );
  const vinculado = await db.cardapioWebVinculo.findUnique({
    where: { recebimentoId_orderId: { recebimentoId: id, orderId: pedido.id } },
    select: { id: true },
  });
  // Aceite automático: só pedido de fora, ao vivo e ainda aguardando.
  if (
    pode.aceitarAutomaticamente &&
    !historico &&
    !vinculado &&
    pedido.sales_channel !== "integration" &&
    pedido.status === "waiting_confirmation"
  ) {
    try {
      await acesso.client.acao(acesso.token, pedido.id, "confirm");
      await db.auditoria.create({
        data: {
          organizacaoId: row.organizacaoId,
          unidadeId: row.unidadeId,
          entidade: "CardapioWebPedido",
          entidadeId: String(pedido.id),
          acao: "ALTEROU",
          valoresDepois: { origem: "ACEITE_AUTOMATICO", acao: "confirm" },
        },
      });
    } catch (erro) {
      // Já aceito por outra pessoa ou sistema: segue; o resto tenta de novo.
      if (!(erro instanceof ErroCw) || erro.codigo !== "transicao") throw erro;
    }
  }
  await db.$transaction(async (tx) => {
    await conferirConcessaoCw(tx, row);
    const atual = await tx.cardapioWebPedido.findUnique({
      where: {
        recebimentoId_orderId: { recebimentoId: id, orderId: pedido.id },
      },
    });
    const vinculo = await tx.cardapioWebVinculo.findUnique({
      where: {
        recebimentoId_orderId: { recebimentoId: id, orderId: pedido.id },
      },
    });
    // Pedido criado por integração e ainda sem vínculo: pode ser o eco de um
    // envio do Tetteo cuja resposta não chegou. Nunca vira uma segunda venda.
    let segurar = false;
    if (
      !vinculo &&
      pedido.sales_channel === "integration" &&
      !atual?.pdvPublicadoEm
    ) {
      const decidido = await tx.cardapioWebDivergencia.findFirst({
        where: {
          recebimentoId: id,
          orderId: pedido.id,
          tipo: "ECO_SEM_VINCULO",
          resolucao: "PEDIDO_DISTINTO",
        },
        select: { id: true },
      });
      const emVoo = decidido
        ? 0
        : await tx.cardapioWebVinculo.count({
            where: {
              recebimentoId: id,
              orderId: null,
              estado: { in: ["PENDENTE", "REVISAO"] },
            },
          });
      if (emVoo) {
        if (evento.tentativas < 4)
          throw new ErroCw(
            "eco",
            "Aguardando a confirmação de um envio do Tetteo em andamento.",
          );
        segurar = true;
        await abrirDivergenciaCw(
          tx,
          row,
          "ECO_SEM_VINCULO",
          `eco:${pedido.id}`,
          {
            orderId: pedido.id,
            detalhe: {
              numero: String(pedido.display_id ?? pedido.id),
              totalCentavos: pedido.total,
              modalidade: pedido.order_type,
              criadoEm: pedido.created_at,
            },
          },
        );
      }
    }
    const revisaoRemota = new Date(pedido.updated_at);
    const publicar =
      row.ambiente === "producao" &&
      pode.publicarNoPdv &&
      !historico &&
      !vinculo &&
      !segurar &&
      atual?.registro !== "HISTORICO";
    if (
      evento.tipo === "CONFERENCIA_PDV" &&
      atual &&
      !atual.pdvPublicadoEm &&
      revisaoRemota < atual.atualizadoNoProvedorEm
    )
      throw new ErroCw(
        "revisao",
        "A revisão atual do pedido ainda não está disponível para o PDV.",
      );
    // O evento pode ser antigo. Só o detalhe atual e sua revisão alteram a projeção.
    if (!atual || revisaoRemota >= atual.atualizadoNoProvedorEm) {
      const dados = {
        estado: pedido.status,
        displayId: pedido.display_id == null ? null : String(pedido.display_id),
        modalidade: pedido.order_type,
        canal: pedido.sales_channel,
        totalCentavos: BigInt(pedido.total),
        criadoNoProvedorEm: new Date(pedido.created_at),
        atualizadoNoProvedorEm: revisaoRemota,
        conferidoEm: new Date(),
        gerencial: resumoGerencialCw(pedido),
        ...(publicar ? { pdvPublicadoEm: new Date() } : {}),
      };
      await tx.cardapioWebPedido.upsert({
        where: {
          recebimentoId_orderId: { recebimentoId: id, orderId: pedido.id },
        },
        create: {
          organizacaoId: row.organizacaoId,
          unidadeId: row.unidadeId,
          recebimentoId: id,
          orderId: pedido.id,
          registro: historico ? "HISTORICO" : "AO_VIVO",
          ...dados,
        },
        update: dados,
      });
      if (publicar)
        await publicarPedidoRecebido(
          tx,
          { organizacaoId: row.organizacaoId, unidadeId: row.unidadeId },
          "CARDAPIO_WEB",
          `${row.ambiente}:${row.merchantId}:${pedido.id}`,
          normalizarPedidoRecebidoCw(pedido),
        );
      if (vinculo) {
        // Retorno de um pedido enviado pelo Tetteo: atualiza o vínculo existente.
        if (
          !vinculo.statusRemoto ||
          !regrideCw(vinculo.statusRemoto, pedido.status)
        )
          await tx.cardapioWebVinculo.update({
            where: { id: vinculo.id },
            data: { statusRemoto: pedido.status },
          });
        if (
          ["canceling", "canceled"].includes(pedido.status) &&
          vinculo.marcoEnviado !== "CANCELADO"
        )
          await abrirDivergenciaCw(
            tx,
            row,
            "CANCELADO_NA_ORIGEM",
            `cancelado:${vinculo.id}`,
            {
              orderId: pedido.id,
              vinculoId: vinculo.id,
              detalhe: { numero: vinculo.numero, status: pedido.status },
            },
          );
      }
      if (!statusConhecidoCw(pedido.status))
        await abrirDivergenciaCw(
          tx,
          row,
          "STATUS_DESCONHECIDO",
          `status:${hashCw(pedido.status).slice(0, 16)}`,
          {
            orderId: pedido.id,
            detalhe: { status: pedido.status.slice(0, 60) },
          },
        );
    }
    await tx.cardapioWebEvento.update({
      where: { id: evento.id },
      data: {
        estado: "PROCESSADO",
        processadoEm: new Date(),
        ultimoErro: null,
      },
    });
    if (!historico)
      await auditarRecebimentoCw(tx, row, evento.id, "PEDIDO_CONFERIDO");
  });
}

async function processarEventos(
  row: ConcessaoCw,
  acesso: AcessoCw,
  pode: CapacidadesCw,
) {
  const id = row.id;
  // Recupera resumos recentes que ainda não viraram cartão (ex.: depois de
  // sair do modo Observação). Importação histórica nunca entra aqui.
  if (row.ambiente === "producao" && pode.publicarNoPdv) {
    const antigos = await db.cardapioWebPedido.findMany({
      where: {
        recebimentoId: id,
        pdvPublicadoEm: null,
        registro: "AO_VIVO",
        canal: { not: "integration" },
        criadoNoProvedorEm: { gt: new Date(Date.now() - 24 * HORA) },
      },
      orderBy: [{ criadoNoProvedorEm: "asc" }, { orderId: "asc" }],
      take: 50,
    });
    if (antigos.length)
      await db.$transaction(async (tx) => {
        await conferirConcessaoCw(tx, row);
        await tx.cardapioWebEvento.createMany({
          skipDuplicates: true,
          data: antigos.map((p) => ({
            organizacaoId: row.organizacaoId,
            unidadeId: row.unidadeId,
            recebimentoId: id,
            eventId: `pdv-v1:${p.id}`,
            origem: "REPROCESSAMENTO",
            tipo: "CONFERENCIA_PDV",
            orderId: p.orderId,
            statusInformado: p.estado,
            ocorridoEm: p.criadoNoProvedorEm,
          })),
        });
      });
  }
  const devidos = {
    recebimentoId: id,
    estado: "PENDENTE",
    proximaTentativaEm: { lte: new Date() },
  };
  const ordem = [
    { recebidoEm: "asc" as const },
    { orderId: "asc" as const },
    { eventId: "asc" as const },
  ];
  // Pedidos ao vivo sempre na frente; o histórico usa a folga da cota.
  const pendentes = [
    ...(await db.cardapioWebEvento.findMany({
      where: { ...devidos, origem: { not: "HISTORICO" } },
      orderBy: ordem,
      take: 3,
    })),
    ...(await db.cardapioWebEvento.findMany({
      where: { ...devidos, origem: "HISTORICO" },
      orderBy: ordem,
      take: 8,
    })),
  ];
  for (const evento of pendentes) {
    try {
      await processarEvento(row, acesso, pode, evento);
    } catch (erro) {
      if (erro instanceof ErroCw && INTERROMPEM.includes(erro.codigo))
        throw erro;
      const codigo = erro instanceof ErroCw ? erro.codigo : "interno";
      await db.$transaction(async (tx) => {
        await conferirConcessaoCw(tx, row);
        await tx.cardapioWebEvento.update({
          where: { id: evento.id },
          data: {
            tentativas: { increment: 1 },
            ultimoErro: codigo,
            // Depois de muitas tentativas o evento sai da fila e fica à
            // espera de reprocessamento manual, sem travar os demais.
            ...(evento.tentativas >= 11 ? { estado: "FALHOU" } : {}),
            proximaTentativaEm: new Date(
              Date.now() +
                (codigo === "eco"
                  ? 30_000 * 2 ** Math.min(evento.tentativas, 4)
                  : esperaCw(evento.tentativas)),
            ),
          },
        });
      });
    }
  }
}

/** Consulta de recuperação: pedidos modificados que não chegaram por webhook. */
async function reconciliar(
  row: ConcessaoCw,
  acesso: AcessoCw,
  pode: CapacidadesCw,
) {
  const id = row.id;
  if (
    row.tentativaReconciliacaoEm &&
    row.tentativaReconciliacaoEm.getTime() >= Date.now() - 60_000
  )
    return;
  const inicio = new Date();
  const dentroDaJanela =
    row.cursor && row.cursor.getTime() > Date.now() - 23 * HORA;
  // Pequena sobreposição para compensar diferença de relógio.
  const cursor = dentroDaJanela
    ? new Date(row.cursor!.getTime() - 120_000)
    : undefined;
  await db.$transaction(async (tx) => {
    await conferirConcessaoCw(tx, row);
    await tx.cardapioWebRecebimento.update({
      where: { id },
      data: { tentativaReconciliacaoEm: inicio },
    });
  });
  const pedidos = await acesso.client.pedidos(acesso.token, cursor);
  await db.$transaction(
    async (tx) => {
      await conferirConcessaoCw(tx, row);
      let novos = 0;
      for (let i = 0; i < pedidos.length; i += 300) {
        const gravados = await tx.cardapioWebEvento.createMany({
          skipDuplicates: true,
          data: pedidos.slice(i, i + 300).map((pedido) => ({
            organizacaoId: row.organizacaoId,
            unidadeId: row.unidadeId,
            recebimentoId: id,
            eventId: `poll:${hashCw(`${pedido.id}:${pedido.updated_at}`)}`,
            origem: "POLLING",
            tipo: "RECONCILIACAO",
            orderId: pedido.id,
            statusInformado: pedido.status,
            ocorridoEm: new Date(pedido.updated_at),
          })),
        });
        novos += gravados.count;
      }
      // Parada maior que a janela de 24 horas: a consulta só cobre as últimas
      // 8 horas. O intervalo perdido é registrado e, se permitido, buscado
      // pelo histórico (que só devolve concluídos e cancelados).
      if (row.cursor && !dentroDaJanela) {
        await abrirDivergenciaCw(
          tx,
          row,
          "LACUNA",
          `lacuna:${row.cursor.toISOString()}`,
          {
            detalhe: {
              de: row.cursor.toISOString(),
              ate: inicio.toISOString(),
              recuperacao: pode.importarHistorico ? "HISTORICO" : "MANUAL",
            },
          },
        );
        if (
          pode.importarHistorico &&
          inicio.getTime() - row.cursor.getTime() < 180 * 24 * HORA &&
          !(await tx.cardapioWebImportacao.findFirst({
            where: {
              recebimentoId: id,
              estado: { in: ["EXECUTANDO", "PAUSADA"] },
            },
            select: { id: true },
          }))
        )
          await tx.cardapioWebImportacao.create({
            data: {
              organizacaoId: row.organizacaoId,
              unidadeId: row.unidadeId,
              recebimentoId: id,
              inicio: new Date(row.cursor.getTime() - HORA),
              fim: inicio,
            },
          });
      }
      // O cursor só avança depois que o lote está gravado na fila.
      await tx.cardapioWebRecebimento.update({
        where: { id },
        data: {
          cursor: inicio,
          ultimaReconciliacaoEm: new Date(),
          ultimoErro: null,
        },
      });
      await tx.cardapioWebExecucao.create({
        data: {
          organizacaoId: row.organizacaoId,
          unidadeId: row.unidadeId,
          recebimentoId: id,
          tipo: "CONSULTA",
          iniciadaEm: inicio,
          terminadaEm: new Date(),
          lidos: pedidos.length,
          novos,
        },
      });
      await tx.cardapioWebExecucao.deleteMany({
        where: {
          recebimentoId: id,
          iniciadaEm: { lt: new Date(Date.now() - 7 * 24 * HORA) },
        },
      });
    },
    { timeout: 10_000 },
  );
}

const comCredencial = {
  OR: [
    { apiKeyCifrada: { not: null } },
    { autenticacao: "OAUTH", conexaoId: { not: null } },
  ],
};
const livre = () => ({
  OR: [{ concessaoAte: null }, { concessaoAte: { lt: new Date() } }],
});

export async function processarRecebimentoCw(id: string) {
  const dono = randomUUID();
  const reservada = await db.cardapioWebRecebimento.updateMany({
    where: {
      id,
      ativo: true,
      AND: [comCredencial, livre()],
      unidade: {
        ativa: true,
        excluidoEm: null,
        organizacao: { ativa: true, excluidoEm: null },
      },
    },
    data: { concessaoDono: dono, concessaoAte: new Date(Date.now() + 45_000) },
  });
  if (!reservada.count) return;
  const registro = await db.cardapioWebRecebimento.findUniqueOrThrow({
    where: { id },
  });
  const row: ConcessaoCw = { ...registro, dono };
  let limpa = false;
  try {
    const acesso = await acessoDoRecebimentoCw(row);
    const pode = (await lerConfiguracaoCw(db, row, row.ambiente)).efetivas;
    if (pode.receberPedidos) {
      await processarEventos(row, acesso, pode);
      await reconciliar(row, acesso, pode);
    }
    if (pode.enviarPedidos) await processarSaidaCw(row, acesso);
    await sincronizarStatusCw(row, acesso, pode);
    if (pode.importarHistorico) await processarImportacaoCw(row, acesso);
    limpa = true;
  } catch (erro) {
    const codigo = erro instanceof ErroCw ? erro.codigo : "interno";
    const fatal = codigo === "reconectar" || codigo === "identidade";
    await db.cardapioWebRecebimento.updateMany({
      where: { id, concessaoDono: dono, revisao: row.revisao },
      data: {
        ultimoErro: codigo,
        falhasSeguidas: { increment: 1 },
        ...(fatal
          ? { ativo: false, apiKeyCifrada: null, webhookTokenHash: null }
          : {}),
        // 429 e falhas repetidas não disparam uma tempestade de consultas.
        tentativaReconciliacaoEm: new Date(),
        concessaoAte: new Date(
          Date.now() +
            pausaDoDisjuntorCw(row.falhasSeguidas + 1, codigo === "limite"),
        ),
      },
    });
  } finally {
    // Uma pausa por erro permanece até o prazo; uma passagem normal libera a concessão.
    if (limpa)
      await db.cardapioWebRecebimento.updateMany({
        where: { id, concessaoDono: dono, revisao: row.revisao },
        data: {
          concessaoDono: null,
          concessaoAte: null,
          falhasSeguidas: 0,
          ultimoErro: null,
        },
      });
  }
}

export async function executarFilaCw() {
  const linhas = await db.cardapioWebRecebimento.findMany({
    where: { ativo: true, AND: [comCredencial, livre()] },
    select: { id: true },
    orderBy: { tentativaReconciliacaoEm: { sort: "asc", nulls: "first" } },
    take: 5,
  });
  for (const row of linhas) await processarRecebimentoCw(row.id);
}

export function iniciarWorkerCw() {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.CARDAPIOWEB_WORKER_ENABLED === "false"
  )
    return;
  const globalWorker = globalThis as typeof globalThis & {
    cwWorker?: ReturnType<typeof setInterval>;
    cwOcupado?: boolean;
  };
  if (globalWorker.cwWorker) return;
  globalWorker.cwWorker = setInterval(() => {
    if (globalWorker.cwOcupado) return;
    globalWorker.cwOcupado = true;
    void executarFilaCw()
      .catch(() =>
        console.error("[cardapioweb] Fila temporariamente indisponível."),
      )
      .finally(() => {
        globalWorker.cwOcupado = false;
      });
  }, 15_000);
  globalWorker.cwWorker.unref();
}
