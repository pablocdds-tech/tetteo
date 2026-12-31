import type { CardapioWebSaida, CardapioWebVinculo } from "@prisma/client";
import { db } from "@/server/db";
import type { AcessoCw } from "./acesso";
import { conferirConcessaoCw, type ConcessaoCw } from "./concessao";
import { ErroCw } from "./config";
import { lerConfiguracaoCw } from "./configuracao";
import { abrirDivergenciaCw } from "./divergencias";
import type { CapacidadesCw } from "./modos";
import { montarPedidoCw, type CorpoPedidoCw } from "./pedido-saida";
import { marcoDaEtapaPdvCw, pedidoDoPdvCw } from "./pdv-leitura";
import { cifrarCw, decifrarCw, type EscopoCw } from "./seguranca";
import {
  destinoDaAcaoCw,
  planejarMarcoCw,
  statusFinalCw,
  type AcaoCw,
} from "./status";
import { classificarFalhaCw, esperaCw } from "./tentativas";

const MAXIMO_DE_TENTATIVAS = 8;
const contextoDaCarga = (row: {
  id: string;
  organizacaoId: string;
  unidadeId: string;
}) =>
  JSON.stringify([
    "cardapioweb:saida:v1",
    row.organizacaoId,
    row.unidadeId,
    row.id,
  ]);

/**
 * Coloca o pedido do PDV na fila de saída. Tudo acontece em uma transação:
 * ou existem o vínculo e a operação de envio, ou nada foi registrado.
 * Pedir de novo o mesmo pedido devolve o vínculo existente (idempotente).
 */
export async function solicitarEnvioCw(scope: EscopoCw, pdvPedidoId: string) {
  return db.$transaction(async (tx) => {
    const ativos = await tx.cardapioWebRecebimento.findMany({
      where: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        ativo: true,
      },
      orderBy: { criadoEm: "asc" },
    });
    const row = ativos.find((r) => r.ambiente === "producao") ?? ativos[0];
    if (!row)
      throw new ErroCw(
        "envio",
        "Conecte a Cardápio Web antes de enviar pedidos.",
      );
    const config = await lerConfiguracaoCw(tx, scope, row.ambiente);
    if (!config.efetivas.enviarPedidos)
      throw new ErroCw(
        "envio",
        "O envio de pedidos está desligado nas configurações da integração.",
      );
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cw-envio:${row.id}:${pdvPedidoId}`}, 0))`;
    const existente = await tx.cardapioWebVinculo.findUnique({
      where: {
        recebimentoId_pdvPedidoId: { recebimentoId: row.id, pdvPedidoId },
      },
    });
    if (existente) return { vinculoId: existente.id, repetido: true };
    const mapas = await tx.cardapioWebMapeamento.findMany({
      where: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        ambiente: row.ambiente,
        merchantId: row.merchantId,
        tipo: "PAGAMENTO",
      },
    });
    const pedido = await pedidoDoPdvCw(
      tx,
      scope,
      pdvPedidoId,
      new Map(mapas.map((m) => [m.chaveInterna, m.idExterno])),
    );
    const montado = montarPedidoCw(pedido);
    if (!montado.ok)
      throw new ErroCw(
        "envio_invalido",
        "O pedido não atende às regras da Cardápio Web.",
        montado.erros,
      );
    const vinculo = await tx.cardapioWebVinculo.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        recebimentoId: row.id,
        referencia: pedido.referencia,
        pdvPedidoId,
        vendaId: pedido.vendaId,
        numero: pedido.numero,
        modalidade: pedido.modalidade,
        totalCentavos: pedido.totalCentavos,
      },
    });
    await tx.cardapioWebSaida.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        recebimentoId: row.id,
        vinculoId: vinculo.id,
        chave: `criar:${pedido.referencia}`,
        cargaCifrada: cifrarCw(
          JSON.stringify(montado.corpo),
          contextoDaCarga(row),
        ),
        solicitadoPorId: scope.usuarioId,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebVinculo",
        entidadeId: vinculo.id,
        acao: "CRIOU",
        valoresDepois: { estado: "ENVIO_SOLICITADO", numero: pedido.numero },
      },
    });
    return { vinculoId: vinculo.id, repetido: false };
  });
}

type Operacao = CardapioWebSaida & { vinculo: CardapioWebVinculo };

async function concluir(
  row: ConcessaoCw,
  op: Operacao,
  remoto: { id: number; status: string },
) {
  await db.$transaction(async (tx) => {
    await conferirConcessaoCw(tx, row);
    await tx.cardapioWebVinculo.update({
      where: { id: op.vinculoId },
      data: {
        orderId: remoto.id,
        estado: "CRIADO",
        statusRemoto: remoto.status,
      },
    });
    await tx.cardapioWebSaida.update({
      where: { id: op.id },
      data: {
        estado: "CONCLUIDA",
        concluidaEm: new Date(),
        cargaCifrada: null,
        ultimoErro: null,
        detalheErro: undefined,
      },
    });
    // O webhook pode ter chegado antes desta resposta: libera o que esperava.
    await tx.cardapioWebEvento.updateMany({
      where: { recebimentoId: row.id, orderId: remoto.id, estado: "PENDENTE" },
      data: { proximaTentativaEm: new Date() },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: row.organizacaoId,
        unidadeId: row.unidadeId,
        entidade: "CardapioWebVinculo",
        entidadeId: op.vinculoId,
        acao: "ALTEROU",
        valoresDepois: { estado: "CRIADO", orderId: remoto.id },
      },
    });
  });
}

/** Procura no fornecedor um pedido de integração que carregue a nossa referência. */
async function procurarRemoto(
  row: ConcessaoCw,
  acesso: AcessoCw,
  op: Operacao,
) {
  const desde = new Date(
    Math.max(op.criadoEm.getTime() - 5 * 60_000, Date.now() - 23 * 3_600_000),
  );
  const pedidos = await acesso.client.pedidos(acesso.token, desde);
  const candidatos = pedidos.filter((p) => p.sales_channel === "integration");
  if (!candidatos.length) return null;
  const vinculados = new Set(
    (
      await db.cardapioWebVinculo.findMany({
        where: {
          recebimentoId: row.id,
          orderId: { in: candidatos.map((p) => p.id) },
        },
        select: { orderId: true },
      })
    ).map((v) => v.orderId),
  );
  for (const candidato of candidatos
    .filter((p) => !vinculados.has(p.id))
    .slice(0, 5)) {
    const detalhe = await acesso.client.pedido(acesso.token, candidato.id);
    // Só o identificador decide. Valor e horário parecidos não unem pedidos.
    if (detalhe.external_order_id === op.vinculo.referencia) return detalhe;
  }
  return null;
}

async function revisar(
  row: ConcessaoCw,
  op: Operacao,
  tipo: "ENVIO_INCERTO" | "ENVIO_RECUSADO",
  motivos: readonly string[],
) {
  await db.$transaction(async (tx) => {
    await conferirConcessaoCw(tx, row);
    await tx.cardapioWebSaida.update({
      where: { id: op.id },
      data: {
        estado: tipo === "ENVIO_RECUSADO" ? "FALHOU" : "REVISAO",
        detalheErro: [...motivos],
        ...(tipo === "ENVIO_RECUSADO" ? { cargaCifrada: null } : {}),
      },
    });
    await tx.cardapioWebVinculo.update({
      where: { id: op.vinculoId },
      data: { estado: tipo === "ENVIO_RECUSADO" ? "FALHOU" : "REVISAO" },
    });
    await abrirDivergenciaCw(tx, row, tipo, `envio:${op.vinculoId}`, {
      vinculoId: op.vinculoId,
      detalhe: { numero: op.vinculo.numero, motivos: [...motivos] },
    });
  });
}

/** Processa a fila de criação de pedidos deste recebimento. */
export async function processarSaidaCw(row: ConcessaoCw, acesso: AcessoCw) {
  const agora = new Date();
  const operacoes = await db.cardapioWebSaida.findMany({
    where: {
      recebimentoId: row.id,
      OR: [
        {
          estado: { in: ["PENDENTE", "INCERTA"] },
          proximaTentativaEm: { lte: agora },
        },
        // Envio interrompido no meio (queda do processo): resultado desconhecido.
        {
          estado: "ENVIANDO",
          atualizadoEm: { lt: new Date(Date.now() - 60_000) },
        },
      ],
    },
    orderBy: { criadoEm: "asc" },
    take: 3,
    include: { vinculo: true },
  });
  for (const op of operacoes) {
    if (op.vinculo.orderId) {
      await concluir(row, op, {
        id: op.vinculo.orderId,
        status: op.vinculo.statusRemoto ?? "waiting_confirmation",
      });
      continue;
    }
    if (op.estado !== "PENDENTE") {
      // Antes de qualquer nova criação, confere se o pedido já existe lá.
      const achado = await procurarRemoto(row, acesso, op);
      if (achado) {
        await concluir(row, op, achado);
        continue;
      }
      if (op.ultimoErro === "existente") {
        await revisar(row, op, "ENVIO_INCERTO", [
          "A Cardápio Web informou que o pedido já existe, mas ele não foi localizado pela referência.",
        ]);
        continue;
      }
    }
    if (op.tentativas >= MAXIMO_DE_TENTATIVAS || !op.cargaCifrada) {
      await revisar(row, op, "ENVIO_INCERTO", [
        "O envio não foi confirmado depois de várias tentativas.",
      ]);
      continue;
    }
    const corpo = JSON.parse(
      decifrarCw(op.cargaCifrada, contextoDaCarga(row)),
    ) as CorpoPedidoCw;
    // O estado "ENVIANDO" é gravado antes da chamada: se o processo cair
    // agora, a próxima passagem sabe que o resultado é desconhecido.
    await db.$transaction(async (tx) => {
      await conferirConcessaoCw(tx, row);
      await tx.cardapioWebSaida.update({
        where: { id: op.id },
        data: { estado: "ENVIANDO", tentativas: { increment: 1 } },
      });
    });
    try {
      const criado = await acesso.client.criarPedido(acesso.token, corpo);
      await concluir(row, op, criado);
    } catch (erro) {
      const codigo = erro instanceof ErroCw ? erro.codigo : "interno";
      const detalhes = erro instanceof ErroCw ? erro.detalhes : [];
      const desfecho = classificarFalhaCw(codigo, true, detalhes);
      if (desfecho === "definitiva") {
        await revisar(row, op, "ENVIO_RECUSADO", detalhes);
        continue;
      }
      await db.cardapioWebSaida.update({
        where: { id: op.id },
        data: {
          estado:
            desfecho === "incerta" || desfecho === "reconciliar"
              ? "INCERTA"
              : "PENDENTE",
          ultimoErro: desfecho === "reconciliar" ? "existente" : codigo,
          proximaTentativaEm: new Date(
            Date.now() +
              (desfecho === "reconciliar"
                ? 30_000
                : codigo === "limite"
                  ? 180_000
                  : esperaCw(op.tentativas)),
          ),
          // Uma recusa por limite não foi enviada: não conta como tentativa.
          ...(codigo === "limite" ? { tentativas: { decrement: 1 } } : {}),
        },
      });
      if (desfecho === "pausar" || codigo === "limite") throw erro;
    }
  }
}

/**
 * Leva à Cardápio Web o andamento dos pedidos enviados pelo Tetteo.
 * Cada marco é informado uma única vez (`marcoEnviado`), e o plano parte do
 * status remoto lido na hora: é isso que evita repetição e atualização circular.
 */
export async function sincronizarStatusCw(
  row: ConcessaoCw,
  acesso: AcessoCw,
  efetivas: CapacidadesCw,
) {
  if (!efetivas.sincronizarStatus) return;
  const vinculos = (
    await db.cardapioWebVinculo.findMany({
      where: {
        recebimentoId: row.id,
        estado: "CRIADO",
        orderId: { not: null },
      },
      orderBy: { atualizadoEm: "desc" },
      take: 100,
    })
  ).filter((v) => !v.statusRemoto || !statusFinalCw(v.statusRemoto));
  if (!vinculos.length) return;
  const pedidos = new Map(
    (
      await db.pdvPedido.findMany({
        where: {
          organizacaoId: row.organizacaoId,
          unidadeId: row.unidadeId,
          id: { in: vinculos.map((v) => v.pdvPedidoId) },
        },
        select: { id: true, status: true, entregadorId: true },
      })
    ).map((p) => [p.id, p]),
  );
  const entregadores = efetivas.sincronizarEntregadores
    ? new Map(
        (
          await db.cardapioWebMapeamento.findMany({
            where: {
              organizacaoId: row.organizacaoId,
              unidadeId: row.unidadeId,
              ambiente: row.ambiente,
              merchantId: row.merchantId,
              tipo: "ENTREGADOR",
            },
          })
        ).map((m) => [m.chaveInterna, m.idExterno]),
      )
    : new Map<string, number>();
  let chamadas = 0;
  for (const v of vinculos) {
    const local = pedidos.get(v.pdvPedidoId);
    if (!local || chamadas >= 5) continue;
    const marco = marcoDaEtapaPdvCw(local.status);
    const entregador =
      acesso.oauth &&
      acesso.escopos.has("drivers") &&
      local.entregadorId &&
      v.modalidade === "ENTREGA"
        ? entregadores.get(local.entregadorId)
        : undefined;
    const mudouMarco = Boolean(marco && marco !== v.marcoEnviado);
    const mudouEntregador = Boolean(
      entregador && entregador !== v.entregadorEnviado,
    );
    if (!mudouMarco && !mudouEntregador) continue;
    chamadas++;
    const remoto = await acesso.client.pedido(acesso.token, v.orderId!);
    const contexto = {
      modalidade: remoto.order_type,
      agendado: Boolean(remoto.schedule),
    };
    let status = remoto.status;
    let recusa: string | null = null;
    const feitas: AcaoCw[] = [];
    try {
      if (mudouEntregador && entregador && !statusFinalCw(status))
        await acesso.client.associarEntregador(
          acesso.token,
          remoto.id,
          entregador,
        );
      if (mudouMarco && marco) {
        const plano = planejarMarcoCw(status, marco, contexto);
        if (plano.tipo === "recusado") recusa = plano.motivo;
        if (plano.tipo === "acoes")
          for (const acao of plano.acoes) {
            await acesso.client.acao(
              acesso.token,
              remoto.id,
              acao,
              acao === "cancel" ? "Cancelado no Tetteo" : undefined,
            );
            feitas.push(acao);
            status = destinoDaAcaoCw(acao, status, contexto) ?? status;
          }
      }
    } catch (erro) {
      if (!(erro instanceof ErroCw) || erro.codigo !== "transicao") throw erro;
      recusa = erro.detalhes[0] ?? erro.message;
    }
    await db.$transaction(async (tx) => {
      await conferirConcessaoCw(tx, row);
      await tx.cardapioWebVinculo.update({
        where: { id: v.id },
        data: {
          statusRemoto: status,
          ...(mudouMarco && marco ? { marcoEnviado: marco } : {}),
          ...(mudouEntregador && entregador && !recusa
            ? { entregadorEnviado: entregador }
            : {}),
        },
      });
      if (recusa)
        await abrirDivergenciaCw(
          tx,
          row,
          "STATUS_RECUSADO",
          `marco:${v.id}:${marco ?? "entregador"}`,
          {
            orderId: remoto.id,
            vinculoId: v.id,
            detalhe: {
              numero: v.numero,
              marco,
              statusRemoto: status,
              motivo: recusa,
            },
          },
        );
      if (feitas.length || mudouEntregador)
        await tx.auditoria.create({
          data: {
            organizacaoId: row.organizacaoId,
            unidadeId: row.unidadeId,
            entidade: "CardapioWebVinculo",
            entidadeId: v.id,
            acao: "ALTEROU",
            valoresDepois: {
              origem: "TETTEO",
              acoes: feitas,
              statusRemoto: status,
              ...(mudouEntregador ? { entregador: true } : {}),
            },
          },
        });
    });
  }
}
