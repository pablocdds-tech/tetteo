import { db } from "@/server/db";
import { andamentoOd } from "./andamento";
import { TIPOS_DE_ACAO_OD, type TipoDeAcaoOd } from "./client";
import { ACOES_POR_PASSAGEM_OD, esperaOd, TENTATIVAS_ACAO_OD } from "./config";
import {
  codigoDoErroOd,
  conferirConcessaoOd,
  daConexao,
  enfileirarOd,
  ERROS_DA_CONEXAO_OD,
  type PassagemOd,
} from "./fila-base";
import { chaveDaVenda } from "./ids";
import { normalizarPedidoOd } from "./pedido";
import { esquemaPedidoOd } from "./schemas";
import { contextoOd, decifrarOd } from "./seguranca";

/**
 * O QUE O TETTEO FAZ COM O PEDIDO: aceita, acompanha a venda e avisa o
 * aplicativo pela caixa de saída.
 */

/** Passo 3: pedido recebido vira venda, ou vai para a equipe com o motivo. */
export async function aceitarRecebidosOd(p: PassagemOd) {
  const pedidos = await db.openDeliveryPedido.findMany({
    where: { ...daConexao(p), estado: "RECEBIDO" },
    orderBy: [{ recebidoEm: "asc" }, { id: "asc" }],
    take: 5,
  });
  for (const pedido of pedidos) {
    const onde = { id: pedido.id, ...daConexao(p), estado: "RECEBIDO" };
    const paraEquipe = async (motivo: string) => {
      await db.$transaction(async (tx) => {
        await conferirConcessaoOd(tx, p);
        await tx.openDeliveryPedido.updateMany({
          where: onde,
          data: { estado: "AGUARDANDO_EQUIPE", motivo: motivo.slice(0, 300) },
        });
      });
    };
    let normalizado: ReturnType<typeof normalizarPedidoOd>;
    try {
      const order = esquemaPedidoOd.parse(
        JSON.parse(
          decifrarOd(
            pedido.detalheCifrado,
            contextoOd(p.escopo, p.conexao.id, "pedido"),
          ),
        ),
      );
      normalizado = normalizarPedidoOd(order, {
        origem: p.conexao.nome,
        chave: chaveDaVenda(p.conexao.id, pedido.orderId),
        fusoHorario: p.fusoHorario,
      });
    } catch {
      await paraEquipe("Não foi possível abrir o pedido guardado.");
      continue;
    }
    if (!normalizado.ok) {
      await paraEquipe(normalizado.motivo);
      continue;
    }
    await conferirConcessaoOd(db, p);
    let resultado: Awaited<ReturnType<PassagemOd["portas"]["aceitar"]>>;
    try {
      resultado = await p.portas.aceitar(p.escopo, normalizado.pedido);
    } catch {
      // Fica RECEBIDO: a próxima passagem tenta de novo, e a chave da venda
      // garante que repetir não cria duas vendas.
      p.avisos.push("aceite");
      continue;
    }
    if (!resultado.ok) {
      await paraEquipe(resultado.motivo);
      continue;
    }
    const { vendaId, numero } = resultado;
    await db.$transaction(async (tx) => {
      await conferirConcessaoOd(tx, p);
      const aceito = await tx.openDeliveryPedido.updateMany({
        where: onde,
        data: {
          estado: "ACEITO",
          vendaId,
          statusEnviado: "COZINHA",
          motivo: null,
        },
      });
      if (aceito.count)
        await enfileirarOd(tx, pedido, "CONFIRM", {
          createdAt: new Date().toISOString(),
          orderExternalCode: String(numero),
          ...(p.preparoMinutos ? { preparationTime: p.preparoMinutos } : {}),
        });
    });
  }
}

/** Passo 4: o que mudou na venda vira aviso para o aplicativo. */
export async function acompanharVendasOd(p: PassagemOd) {
  const pedidos = await db.openDeliveryPedido.findMany({
    where: { ...daConexao(p), estado: "ACEITO", vendaId: { not: null } },
    orderBy: [{ atualizadoEm: "asc" }, { id: "asc" }],
    take: 100,
    select: {
      id: true,
      organizacaoId: true,
      unidadeId: true,
      vendaId: true,
      statusEnviado: true,
      cancelamentoPedido: true,
      resumo: true,
    },
  });
  if (!pedidos.length) return;
  let situacoes: Awaited<ReturnType<PassagemOd["portas"]["situacoes"]>>;
  try {
    situacoes = await p.portas.situacoes(
      p.escopo,
      pedidos.flatMap((pedido) => (pedido.vendaId ? [pedido.vendaId] : [])),
    );
  } catch {
    p.avisos.push("andamento");
    return;
  }
  const porVenda = new Map(situacoes.map((s) => [s.vendaId, s]));
  for (const pedido of pedidos) {
    const situacao = pedido.vendaId ? porVenda.get(pedido.vendaId) : undefined;
    if (!situacao) continue;
    const resumo = (pedido.resumo ?? {}) as Record<string, unknown>;
    const passo = andamentoOd(
      {
        statusEnviado: pedido.statusEnviado,
        modalidade: String(resumo.modalidade ?? ""),
        enviarEntregue: resumo.enviarEntregue === true,
        cancelamentoPedido: pedido.cancelamentoPedido,
      },
      situacao,
    );
    if (!passo) continue;
    await db.$transaction(async (tx) => {
      await conferirConcessaoOd(tx, p);
      const mudou = await tx.openDeliveryPedido.updateMany({
        where: {
          id: pedido.id,
          ...daConexao(p),
          estado: "ACEITO",
          statusEnviado: pedido.statusEnviado,
        },
        data: {
          statusEnviado: passo.statusEnviado,
          ...(passo.estado
            ? { estado: passo.estado, cancelamentoPedido: false }
            : {}),
        },
      });
      if (!mudou.count) return;
      for (const [ordem, acao] of passo.acoes.entries())
        await enfileirarOd(tx, pedido, acao.tipo, acao.corpo, {
          ordem,
          // Um segundo pedido de cancelamento aceito precisa sair de novo.
          reabrir: acao.tipo === "ACCEPT_CANCELLATION",
        });
    });
  }
}

const SOBRE_CANCELAMENTO: string[] = [
  "REQUEST_CANCELLATION",
  "ACCEPT_CANCELLATION",
  "DENY_CANCELLATION",
];

/**
 * Passo 5: envia a caixa de saída. Dentro de um pedido a ordem é a de criação:
 * uma ação não sai antes de a anterior ter dado certo.
 */
export async function enviarAcoesOd(p: PassagemOd) {
  const acoes = await db.openDeliveryAcao.findMany({
    where: {
      ...p.escopo,
      estado: "PENDENTE",
      pedido: { conexaoId: p.conexao.id },
    },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    take: 60,
    include: { pedido: { select: { orderId: true } } },
  });
  if (!acoes.length) return;
  const comFalha = new Set(
    (
      await db.openDeliveryAcao.findMany({
        where: {
          ...p.escopo,
          estado: "FALHOU",
          pedidoId: { in: [...new Set(acoes.map((a) => a.pedidoId))] },
        },
        select: { pedidoId: true },
      })
    ).map((a) => a.pedidoId),
  );
  const parados = new Set<string>();
  let enviadas = 0;
  for (const acao of acoes) {
    if (enviadas >= ACOES_POR_PASSAGEM_OD) break;
    if (parados.has(acao.pedidoId)) continue;
    // Etapa anterior que falhou segura as seguintes; cancelamento passa.
    if (
      acao.proximaTentativaEm.getTime() > Date.now() ||
      (comFalha.has(acao.pedidoId) && !SOBRE_CANCELAMENTO.includes(acao.tipo))
    ) {
      parados.add(acao.pedidoId);
      continue;
    }
    const onde = { id: acao.id, ...p.escopo, estado: "PENDENTE" };
    const enviada = () =>
      db.openDeliveryAcao.updateMany({
        where: onde,
        data: { estado: "ENVIADA", enviadaEm: new Date(), ultimoErro: null },
      });
    enviadas++;
    try {
      await conferirConcessaoOd(db, p);
      if (!(TIPOS_DE_ACAO_OD as readonly string[]).includes(acao.tipo))
        throw new Error("tipo");
      await p.cliente.acao(
        acao.pedido.orderId,
        acao.tipo as TipoDeAcaoOd,
        acao.corpo,
      );
      await enviada();
    } catch (erro) {
      const codigo = codigoDoErroOd(erro);
      if (ERROS_DA_CONEXAO_OD.includes(codigo)) throw erro;
      // 422: o aplicativo já estava nesse estado. Conta como feito.
      if (codigo === "ja-feito") {
        await enviada();
        continue;
      }
      const tentativas = acao.tentativas + 1;
      const definitivo = ["contrato", "permissao", "interno"].includes(codigo);
      const desistir = definitivo
        ? tentativas >= TENTATIVAS_ACAO_OD
        : tentativas >= 60;
      await db.openDeliveryAcao.updateMany({
        where: onde,
        data: {
          tentativas,
          ultimoErro: codigo,
          estado: desistir ? "FALHOU" : "PENDENTE",
          proximaTentativaEm: new Date(Date.now() + esperaOd(acao.tentativas)),
        },
      });
      parados.add(acao.pedidoId);
      p.avisos.push(codigo);
    }
  }
}
