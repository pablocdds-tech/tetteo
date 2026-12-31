import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";
import type { EntregaSnapshot } from "../entrega-types";
import { areaDoBairro, nomeBonito } from "../online/cardapio";
import { CODIGO } from "../online/codigo";
import type { FormaOnline } from "../online/formas";
import { situacaoDaLoja, textoDaSituacao } from "../online/horario";
import {
  conferirItensOnline,
  esquemaPedidoOnline,
  observacaoParaCozinha,
  primeiroNome,
  resumirCodigo,
} from "../online/pedido";
import type { StatusPedido } from "../pedido-types";
import { ErroPdv } from "../schemas/erro";
import { esquemaFinalizar } from "../schemas/venda";
import type { ItemVendaPdv } from "../types";
import { lojaPublicada } from "./cardapio-online";
import { listarAreasDaUnidade } from "./entregas";
import { exigirEscopo } from "./escopo";
import { catalogo, registrarVendaNaTransacao, travarUnidade } from "./pdv";

type PedidoBanco = Prisma.PdvPedidoOnlineGetPayload<object>;
type EntregaOnline = {
  endereco: {
    logradouro: string;
    numero: string;
    complemento: string;
    bairro: string;
    cidade: string;
    uf: string;
    cep: string;
    referencia: string;
  };
  areaNome: string;
  prazoMinutos: number;
};
const json = (valor: unknown) =>
  JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue;
/** Quantos pedidos esperando cada telefone, e a loja inteira, podem ter. */
export const LIMITE_POR_TELEFONE = 3;
export const LIMITE_NA_FILA = 100;

/**
 * Recebe o pedido de quem não tem conta. Só o que o servidor calcula é
 * gravado; o total do navegador serve para avisar que o preço mudou.
 */
export async function receberPedidoOnline(
  entrada: unknown,
  agora = new Date(),
): Promise<void> {
  const dados = esquemaPedidoOnline.parse(entrada);
  const { codigo, ...conteudo } = dados;
  const codigoHash = resumirCodigo(codigo);
  const payloadHash = createHash("sha256")
    .update(JSON.stringify(conteudo))
    .digest("hex");
  await db.$transaction(
    async (tx) => {
      const loja = await lojaPublicada(tx);
      if (!loja)
        throw new ErroPdv("O cardápio está fora do ar. Tente mais tarde.");
      const escopo = {
        organizacaoId: loja.organizacaoId,
        unidadeId: loja.unidadeId,
      };
      // Fila própria: um cliente enviando pedido nunca segura o caixa.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pdv-fila-online:${escopo.unidadeId}`},0))`;
      const anterior = await tx.pdvPedidoOnline.findUnique({
        where: { codigoHash },
      });
      if (anterior) {
        if (anterior.payloadHash === payloadHash) return;
        throw new ErroPdv(
          "Este pedido já foi enviado. Acompanhe por ele ou comece outro.",
        );
      }
      const { config } = loja;
      const situacao = situacaoDaLoja(config, loja.pausadaAte, agora);
      if (!situacao.aberta) throw new ErroPdv(`${textoDaSituacao(situacao)}.`);
      if (dados.modalidade === "ENTREGA" && !config.aceitaEntrega)
        throw new ErroPdv("No momento a loja só atende retirada.");
      if (dados.modalidade === "RETIRADA" && !config.aceitaRetirada)
        throw new ErroPdv("No momento a loja não atende retirada.");
      if (!config.formas.includes(dados.pagamento))
        throw new ErroPdv(
          "Esta forma de pagamento não está disponível. Escolha outra.",
        );
      const calculado = conferirItensOnline(
        await catalogo(tx, escopo.organizacaoId),
        dados.itens,
        loja.emFalta,
        config.categorias.filter((c) => !c.visivel).map((c) => c.nome),
      );
      if (calculado.subtotalCentavos < config.minimoCentavos)
        throw new ErroPdv(
          `O pedido mínimo é ${(config.minimoCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, sem contar a entrega.`,
        );
      let entrega: EntregaOnline | null = null;
      let freteCentavos = 0;
      if (dados.endereco) {
        const area = areaDoBairro(
          await listarAreasDaUnidade(escopo, tx),
          dados.endereco.bairro,
        );
        if (!area)
          throw new ErroPdv(
            "Ainda não entregamos neste bairro. Você pode escolher a retirada.",
          );
        freteCentavos = area.freteCentavos;
        entrega = {
          endereco: {
            ...dados.endereco,
            cidade: area.cidade,
            uf: area.uf,
            cep: "",
          },
          areaNome: area.nome,
          prazoMinutos: area.prazoMinutos,
        };
      }
      const totalCentavos = calculado.subtotalCentavos + freteCentavos;
      if (totalCentavos !== dados.totalCentavos)
        throw new ErroPdv(
          "Algum preço mudou enquanto você escolhia. Atualize a página e confira o total.",
        );
      const [doTelefone, naFila] = await Promise.all([
        tx.pdvPedidoOnline.count({
          where: { ...escopo, status: "NOVO", telefone: dados.telefone },
        }),
        tx.pdvPedidoOnline.count({ where: { ...escopo, status: "NOVO" } }),
      ]);
      if (doTelefone >= LIMITE_POR_TELEFONE)
        throw new ErroPdv(
          "Você já tem pedidos esperando a confirmação da loja. Aguarde a resposta ou fale com a gente no WhatsApp.",
        );
      if (naFila >= LIMITE_NA_FILA)
        throw new ErroPdv(
          "Estamos com muitos pedidos agora. Tente de novo em alguns minutos.",
        );
      await tx.pdvPedidoOnline.create({
        data: {
          ...escopo,
          codigoHash,
          payloadHash,
          nome: dados.nome,
          telefone: dados.telefone,
          modalidade: dados.modalidade,
          ...(entrega ? { entrega: json(entrega) } : {}),
          pagamento: dados.pagamento,
          trocoParaCentavos: dados.trocoParaCentavos ?? null,
          observacao: dados.observacao,
          itens: json(calculado.itens),
          subtotalCentavos: calculado.subtotalCentavos,
          freteCentavos,
          totalCentavos,
        },
      });
    },
    { timeout: 15_000 },
  );
}

// ------------------------------------------------------------------ equipe

export type PedidoOnlineNaTela = {
  id: string;
  status: "NOVO" | "ACEITO" | "RECUSADO";
  nome: string;
  telefone: string;
  modalidade: "ENTREGA" | "RETIRADA";
  entrega: EntregaOnline | null;
  pagamento: FormaOnline;
  trocoParaCentavos: number | null;
  observacao: string;
  itens: ItemVendaPdv[];
  subtotalCentavos: number;
  freteCentavos: number;
  totalCentavos: number;
  motivoRecusa: string | null;
  criadoEm: string;
  decididoEm: string | null;
  decididoPor: string | null;
};
const naTela = (p: PedidoBanco): PedidoOnlineNaTela => ({
  id: p.id,
  status: p.status as PedidoOnlineNaTela["status"],
  nome: p.nome,
  telefone: p.telefone,
  modalidade: p.modalidade as PedidoOnlineNaTela["modalidade"],
  entrega: p.entrega as EntregaOnline | null,
  pagamento: p.pagamento as FormaOnline,
  trocoParaCentavos: p.trocoParaCentavos,
  observacao: p.observacao,
  itens: p.itens as unknown as ItemVendaPdv[],
  subtotalCentavos: p.subtotalCentavos,
  freteCentavos: p.freteCentavos,
  totalCentavos: p.totalCentavos,
  motivoRecusa: p.motivoRecusa,
  criadoEm: p.criadoEm.toISOString(),
  decididoEm: p.decididoEm?.toISOString() ?? null,
  decididoPor: p.decididoPor,
});
export async function listarPedidosOnline(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  const [novos, decididos] = await Promise.all([
    db.pdvPedidoOnline.findMany({
      where: { ...escopo, status: "NOVO" },
      orderBy: { criadoEm: "asc" },
      take: LIMITE_NA_FILA,
    }),
    db.pdvPedidoOnline.findMany({
      where: {
        ...escopo,
        status: { not: "NOVO" },
        decididoEm: { gte: new Date(Date.now() - 12 * 3_600_000) },
      },
      orderBy: { decididoEm: "desc" },
      take: 30,
    }),
  ]);
  return { novos: novos.map(naTela), decididos: decididos.map(naTela) };
}
/** Para o aviso em todo o PDV: só a contagem, sem dado de cliente. */
export async function contarPedidosOnline(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  const [novos, publicada] = await Promise.all([
    db.pdvPedidoOnline.count({ where: { ...escopo, status: "NOVO" } }),
    db.pdvLojaOnline.count({ where: { ...escopo, publicada: true } }),
  ]);
  return { novos, publicada: publicada > 0 };
}
/** Telefone do pedido à espera, para a tela ligar ao cadastro do cliente. */
export async function contatoDoPedidoOnline(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  return db.pdvPedidoOnline.findFirst({
    where: { ...escopo, id, status: "NOVO" },
    select: { nome: true, telefone: true },
  });
}

const identificador = z.string().trim().min(1).max(100);
export async function aceitarPedidoOnline(
  ctx: ContextoSessao,
  entrada: unknown,
): Promise<{ vendaId: string }> {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  const { id, clienteId } = z
    .object({ id: identificador, clienteId: identificador.optional() })
    .strict()
    .parse(entrada);
  if (clienteId && !pode(ctx, "crm.ver"))
    throw new SemPermissao("consultar clientes do CRM");
  return db.$transaction(
    async (tx) => {
      // A trava da unidade serializa duas pessoas aceitando ao mesmo tempo.
      await travarUnidade(tx, escopo);
      const p = await tx.pdvPedidoOnline.findFirst({
        where: { ...escopo, id },
      });
      if (!p) throw new ErroPdv("Pedido indisponível nesta unidade.");
      if (p.vendaId) return { vendaId: p.vendaId };
      if (p.status === "RECUSADO")
        throw new ErroPdv("Este pedido já foi recusado.");
      const caixa = await tx.pdvCaixa.findFirst({
        where: { ...escopo, fechadoEm: null },
        select: { id: true },
      });
      if (!caixa)
        throw new ErroPdv(
          "Abra o caixa para aceitar pedidos do cardápio online.",
        );
      const pedido = naTela(p);
      const vendaId = await registrarVendaNaTransacao(
        tx,
        ctx,
        escopo,
        esquemaFinalizar.parse({
          chave: p.id,
          caixaId: caixa.id,
          ...(clienteId ? { clienteId } : {}),
          modalidade: p.modalidade,
          ...(pedido.entrega
            ? {
                entrega: {
                  destinatario: p.nome,
                  telefone: p.telefone,
                  endereco: pedido.entrega.endereco,
                  freteCentavos: p.freteCentavos,
                  prazoMinutos: pedido.entrega.prazoMinutos,
                  // Congelado: a área pode ter mudado desde o pedido.
                  motivoFreteManual: `Taxa do cardápio online (${pedido.entrega.areaNome})`,
                },
              }
            : {}),
          observacao: observacaoParaCozinha(p),
          itens: pedido.itens.map((i) => ({
            produtoId: i.produtoId,
            quantidade: i.quantidade,
            opcoes: i.opcoes,
            observacao: i.observacao,
          })),
          descontoCentavos: 0,
          taxaCentavos: 0,
          pagamentoPendente: true,
          pagamentos: [],
        }),
      );
      const venda = await tx.pdvVenda.findUniqueOrThrow({
        where: { id: vendaId },
        select: { totalCentavos: true },
      });
      if (venda.totalCentavos !== p.totalCentavos)
        throw new ErroPdv(
          "O preço mudou no catálogo depois deste pedido. Volte o preço que o cliente viu para aceitar, ou recuse e avise o cliente.",
        );
      await decidir(tx, ctx, p, { status: "ACEITO", vendaId });
      return { vendaId };
    },
    { timeout: 20_000 },
  );
}
export async function recusarPedidoOnline(
  ctx: ContextoSessao,
  entrada: unknown,
) {
  const escopo = await exigirEscopo(ctx, "pdv.vender");
  const { id, motivo } = z
    .object({
      id: identificador,
      motivo: z.string().trim().min(3).max(200),
    })
    .strict()
    .parse(entrada);
  await db.$transaction(async (tx) => {
    await travarUnidade(tx, escopo);
    const p = await tx.pdvPedidoOnline.findFirst({ where: { ...escopo, id } });
    if (!p) throw new ErroPdv("Pedido indisponível nesta unidade.");
    if (p.status === "RECUSADO") return;
    if (p.status === "ACEITO")
      throw new ErroPdv(
        "Este pedido já foi aceito. Cancele pela Gestão de pedidos.",
      );
    await decidir(tx, ctx, p, { status: "RECUSADO", motivoRecusa: motivo });
  });
}
async function decidir(
  tx: Prisma.TransactionClient,
  ctx: ContextoSessao,
  p: PedidoBanco,
  dados:
    | { status: "ACEITO"; vendaId: string }
    | { status: "RECUSADO"; motivoRecusa: string },
) {
  await tx.pdvPedidoOnline.update({
    where: { id: p.id },
    data: {
      ...dados,
      decididoEm: new Date(),
      decididoPorId: ctx.usuario.id,
      decididoPor: ctx.usuario.nome,
    },
  });
  // Sem nome, telefone ou endereço: a auditoria guarda a decisão.
  await tx.auditoria.create({
    data: {
      organizacaoId: p.organizacaoId,
      unidadeId: p.unidadeId,
      usuarioId: ctx.usuario.id,
      entidade: "PdvPedidoOnline",
      entidadeId: p.id,
      acao: "ALTEROU",
      valoresAntes: { status: p.status },
      valoresDepois: { ...dados, totalCentavos: p.totalCentavos },
    },
  });
}

// ----------------------------------------------------------------- cliente

export type EtapaDoCliente =
  | "RECEBIDO"
  | "PREPARO"
  | "PRONTO"
  | "A_CAMINHO"
  | "ENTREGUE"
  | "RECUSADO"
  | "CANCELADO";
export type AcompanhamentoOnline = {
  loja: { nome: string; whatsapp: string; endereco: string };
  etapa: EtapaDoCliente;
  /** Número do PDV, que só existe depois do aceite. */
  numero: number | null;
  nome: string;
  modalidade: "ENTREGA" | "RETIRADA";
  motivo: string | null;
  previstoEm: string | null;
  pagamento: FormaOnline;
  trocoParaCentavos: number | null;
  itens: {
    quantidade: number;
    nome: string;
    opcoes: string[];
    totalCentavos: number;
  }[];
  subtotalCentavos: number;
  freteCentavos: number;
  totalCentavos: number;
  criadoEm: string;
};
const ETAPA: Record<StatusPedido, EtapaDoCliente> = {
  AGENDADO: "PREPARO",
  COZINHA: "PREPARO",
  AGUARDANDO_COLETA: "PRONTO",
  SAIU_ENTREGA: "A_CAMINHO",
  ENTREGUE: "ENTREGUE",
  CANCELADO: "CANCELADO",
};
const VALIDADE_DO_LINK = 30 * 86_400_000;

/** Quem tem o link vê o andamento; nunca o telefone nem o endereço. */
export async function acompanharPedidoOnline(
  codigo: string,
): Promise<AcompanhamentoOnline | null> {
  if (!CODIGO.test(codigo)) return null;
  const p = await db.pdvPedidoOnline.findUnique({
    where: { codigoHash: resumirCodigo(codigo) },
  });
  if (!p || p.criadoEm.getTime() < Date.now() - VALIDADE_DO_LINK) return null;
  const [loja, venda] = await Promise.all([
    db.pdvLojaOnline.findUnique({
      where: {
        organizacaoId_unidadeId: {
          organizacaoId: p.organizacaoId,
          unidadeId: p.unidadeId,
        },
      },
    }),
    p.vendaId
      ? db.pdvVenda.findUnique({
          where: { id: p.vendaId },
          select: {
            entrega: true,
            pedido: { select: { numero: true, status: true } },
          },
        })
      : null,
  ]);
  const config = loja?.conteudo as {
    nome: string;
    whatsapp: string;
    endereco: string;
    retiradaMinutos: number;
  } | null;
  if (!config) return null;
  const etapa: EtapaDoCliente =
    p.status === "NOVO"
      ? "RECEBIDO"
      : p.status === "RECUSADO"
        ? "RECUSADO"
        : ETAPA[venda!.pedido!.status as StatusPedido];
  const previstoEm =
    p.status !== "ACEITO"
      ? null
      : ((venda?.entrega as EntregaSnapshot | null)?.previstoEm ??
        new Date(
          p.decididoEm!.getTime() + config.retiradaMinutos * 60_000,
        ).toISOString());
  return {
    loja: {
      nome: config.nome,
      whatsapp: config.whatsapp,
      endereco: config.endereco,
    },
    etapa,
    numero: venda?.pedido?.numero ?? null,
    nome: primeiroNome(p.nome),
    modalidade: p.modalidade as "ENTREGA" | "RETIRADA",
    motivo: p.motivoRecusa,
    previstoEm,
    pagamento: p.pagamento as FormaOnline,
    trocoParaCentavos: p.trocoParaCentavos,
    itens: (p.itens as unknown as ItemVendaPdv[]).map((i) => ({
      quantidade: i.quantidade,
      nome: nomeBonito(i.nome),
      opcoes: i.complementos.map((c) => nomeBonito(c.nome)),
      totalCentavos: i.totalCentavos,
    })),
    subtotalCentavos: p.subtotalCentavos,
    freteCentavos: p.freteCentavos,
    totalCentavos: p.totalCentavos,
    criadoEm: p.criadoEm.toISOString(),
  };
}
