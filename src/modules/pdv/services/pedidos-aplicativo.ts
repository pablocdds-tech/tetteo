import { z } from "zod";
import {
  contextoDeFundo,
  pode,
  type ContextoSessao,
} from "@/core/sessao/nucleo";
import { SemPermissao } from "@/lib/erros";
import type {
  CardapioParaAplicativos,
  PedidoDeAplicativo,
  ResultadoPedidoDeAplicativo,
  SituacaoDaVenda,
} from "@/lib/pedido-aplicativo";
import { db } from "@/server/db";
import { CHAVE_LOGO, montarCardapio } from "../online/cardapio";
import { configInicial, esquemaConfigLoja } from "../online/config";
import { ErroPdv } from "../schemas/erro";
import {
  conciliarPedidoDeAplicativo,
  entregaDaVenda,
  maisRecente,
  MOTIVO_CONTAS,
  MOTIVO_ENDERECO,
  observacaoDoItem,
  observacaoDoPedidoDeAplicativo,
  pagamentoDaVenda,
  produtoParaAplicativos,
} from "../schemas/pedido-aplicativo";
import { calcularPrecoItem, esquemaFinalizar } from "../schemas/venda";
import { lerVitrine } from "./cardapio-online";
import { catalogo, registrarVendaNaTransacao, travarUnidade } from "./pdv";

/**
 * O QUE O PDV OFERECE A QUALQUER APLICATIVO DE PEDIDOS.
 *
 * Nada aqui sabe de Open Delivery, iFood ou outro padrão: o cardápio sai e o
 * pedido entra no formato neutro de `@/lib/pedido-aplicativo`. Quem fala o
 * protocolo é o conector; quem junta os dois é a costura da rota.
 */
type Escopo = { organizacaoId: string; unidadeId: string };

const MOTIVO_CAIXA = "O caixa está fechado. Abra o caixa e tente de novo.";
const MOTIVO_OPERADOR =
  "Quem abriu o caixa não pode mais vender nesta unidade. Abra o caixa de novo.";
const MOTIVO_PRODUTO = "Um item do pedido não existe mais no catálogo do PDV.";
const MOTIVO_FORMATO = "O pedido veio com um dado que o PDV não aceita.";
const MOTIVO_UNIDADE = "Esta unidade não está ativa no PDV.";

const unidadeAtiva = (escopo: Escopo) =>
  db.unidade.findFirst({
    where: {
      id: escopo.unidadeId,
      organizacaoId: escopo.organizacaoId,
      ativa: true,
      excluidoEm: null,
      organizacao: { ativa: true, excluidoEm: null },
    },
    select: { nome: true, fusoHorario: true },
  });

/** O cardápio da unidade para qualquer aplicativo. Nulo se a unidade não existe ou está inativa. */
export async function cardapioParaAplicativos(
  escopo: Escopo,
  agora = new Date(),
): Promise<CardapioParaAplicativos | null> {
  const { organizacaoId, unidadeId } = escopo;
  const unidade = await unidadeAtiva(escopo);
  if (!unidade) return null;
  const [loja, produtos, vitrine, mudouVitrine, mudouProduto, mudouFicha] =
    await Promise.all([
      db.pdvLojaOnline.findUnique({
        where: { organizacaoId_unidadeId: { organizacaoId, unidadeId } },
      }),
      catalogo(db, organizacaoId),
      lerVitrine({ organizacaoId, unidadeId }),
      db.pdvVitrine.aggregate({
        where: { organizacaoId, unidadeId },
        _max: { atualizadoEm: true },
      }),
      db.pdvProduto.aggregate({
        where: { organizacaoId },
        _max: { atualizadoEm: true },
      }),
      // Sem filtro de ativo: produto desativado ou apagado também muda o cardápio.
      db.fichaTecnica.aggregate({
        where: { organizacaoId, tipo: "PRATO" },
        _max: { atualizadoEm: true },
      }),
    ]);
  // A loja não precisa estar publicada no endereço próprio para atender aplicativos.
  const config = loja
    ? esquemaConfigLoja.parse(loja.conteudo)
    : configInicial(unidade.nome);
  const emFalta = loja ? z.array(z.string()).parse(loja.emFalta) : [];
  const pausadaAte = loja?.pausadaAte ?? null;
  const { categorias } = montarCardapio({
    produtos,
    categorias: config.categorias,
    destaques: [],
    emFalta,
    vitrine,
  });
  return {
    loja: {
      nome: config.nome,
      whatsapp: config.whatsapp,
      aceitaEntrega: config.aceitaEntrega,
      aceitaRetirada: config.aceitaRetirada,
      minimoCentavos: config.minimoCentavos,
      retiradaMinutos: config.retiradaMinutos,
      // `horarios` já é guardado com o domingo na posição 0.
      horarios: config.horarios.map((d) => ({
        aberto: d.aberto,
        abre: d.abre,
        fecha: d.fecha,
      })),
      fechamentos: [...config.fechamentos],
      pausada: !!pausadaAte && pausadaAte > agora,
      logo: vitrine.find((v) => v.chave === CHAVE_LOGO)?.arquivoId ?? null,
      fusoHorario: unidade.fusoHorario,
    },
    categorias: categorias.map((c) => ({
      nome: c.nome,
      produtos: c.produtos.map(produtoParaAplicativos),
    })),
    atualizadoEm: maisRecente(
      [
        loja?.atualizadoEm,
        mudouVitrine._max.atualizadoEm,
        mudouProduto._max.atualizadoEm,
        mudouFicha._max.atualizadoEm,
        // A pausa que venceu mudou o cardápio na hora em que venceu.
        pausadaAte && pausadaAte <= agora ? pausadaAte : null,
      ],
      agora,
    ).toISOString(),
  };
}

/** Recusa de negócio: sai da transação desfazendo tudo o que ela gravou. */
class Recusa extends Error {
  constructor(readonly motivo: string) {
    super(motivo);
    this.name = "RecusaDePedidoDeAplicativo";
  }
}

/** Quem abriu o caixa ainda pode vender nesta unidade? */
function podeVender(ctx: ContextoSessao | null, escopo: Escopo) {
  return (
    !!ctx &&
    pode(ctx, "pdv.ver") &&
    pode(ctx, "pdv.vender") &&
    ctx.organizacao.id === escopo.organizacaoId &&
    ctx.unidadeAtiva?.id === escopo.unidadeId &&
    ctx.unidadesVisiveis.some((u) => u.id === escopo.unidadeId)
  );
}
const caixaAbertoDaUnidade = (
  tx: Pick<typeof db, "pdvCaixa">,
  { organizacaoId, unidadeId }: Escopo,
) =>
  tx.pdvCaixa.findFirst({
    where: { organizacaoId, unidadeId, fechadoEm: null },
    orderBy: { abertoEm: "desc" },
    select: { id: true, abertoPorId: true },
  });

/**
 * Cria a venda de um pedido vindo de um aplicativo, sem ninguém clicar.
 *
 * Não levanta erro por motivo de negócio: devolve `{ ok: false, motivo }`, e o
 * motivo nunca leva dado do cliente. Falha de infraestrutura continua subindo.
 */
export async function registrarPedidoDeAplicativo(
  escopo: Escopo,
  pedido: PedidoDeAplicativo,
): Promise<ResultadoPedidoDeAplicativo> {
  const { organizacaoId, unidadeId } = escopo;
  // Sem chave estável não há como garantir que repetir não duplica a venda.
  if (!z.string().uuid().safeParse(pedido.chave).success)
    return { ok: false, motivo: MOTIVO_FORMATO };
  if (!(await unidadeAtiva(escopo)))
    return { ok: false, motivo: MOTIVO_UNIDADE };
  // O contexto de quem abriu o caixa é lido ANTES da transação: lá dentro a
  // trava da unidade já está tomada e não convém pedir outra conexão ao banco.
  const previsto = await caixaAbertoDaUnidade(db, escopo);
  let responsavel = previsto
    ? {
        usuarioId: previsto.abertoPorId,
        ctx: await contextoDeFundo(previsto.abertoPorId, unidadeId),
      }
    : null;
  try {
    return await db.$transaction(
      async (tx) => {
        // A mesma trava das vendas do balcão: repetição em paralelo espera aqui.
        await travarUnidade(tx, escopo);
        const anterior = await tx.pdvVenda.findUnique({
          where: {
            organizacaoId_unidadeId_chave: {
              organizacaoId,
              unidadeId,
              chave: pedido.chave,
            },
          },
          select: { id: true },
        });
        if (anterior)
          return {
            ok: true,
            ...(await numeroDaVenda(tx, escopo, anterior.id)),
          };

        const caixa = await caixaAbertoDaUnidade(tx, escopo);
        if (!caixa) throw new Recusa(MOTIVO_CAIXA);
        // O caixa trocou de mãos entre a leitura e a trava: lê de novo.
        if (responsavel?.usuarioId !== caixa.abertoPorId)
          responsavel = {
            usuarioId: caixa.abertoPorId,
            ctx: await contextoDeFundo(caixa.abertoPorId, unidadeId),
          };
        const ctx = responsavel.ctx;
        if (!ctx || !podeVender(ctx, escopo)) throw new Recusa(MOTIVO_OPERADOR);

        if (!Array.isArray(pedido.itens) || !pedido.itens.length)
          throw new Recusa(MOTIVO_FORMATO);
        const produtos = await catalogo(tx, organizacaoId);
        let subtotalPdv = 0;
        for (const item of pedido.itens) {
          const produto = produtos.find((p) => p.id === item.produtoId);
          if (!produto) throw new Recusa(MOTIVO_PRODUTO);
          if (!Number.isSafeInteger(item.quantidade) || item.quantidade < 1)
            throw new Recusa(MOTIVO_FORMATO);
          // ErroPdv das opções (repetida, desconhecida, fora do mínimo e do
          // máximo do grupo) sai pelo `catch` de fora com a mensagem do PDV.
          subtotalPdv +=
            calcularPrecoItem(produto, item.opcoes) * item.quantidade;
        }

        const entrega =
          pedido.modalidade === "ENTREGA" ? entregaDaVenda(pedido) : null;
        if (pedido.modalidade === "ENTREGA" && !entrega)
          throw new Recusa(MOTIVO_ENDERECO);
        const contas = conciliarPedidoDeAplicativo(subtotalPdv, {
          itensCentavos: pedido.itensCentavos,
          outrasTaxasCentavos: pedido.outrasTaxasCentavos,
          descontoCentavos: pedido.descontoCentavos,
          totalCentavos: pedido.totalCentavos,
          freteCentavos: entrega?.freteCentavos ?? 0,
          pagoCentavos: pedido.pagamento.pagoCentavos,
          pendenteCentavos: pedido.pagamento.pendenteCentavos,
        });
        if (!contas.ok) throw new Recusa(MOTIVO_CONTAS);

        const dados = esquemaFinalizar.safeParse({
          chave: pedido.chave,
          caixaId: caixa.id,
          modalidade: pedido.modalidade,
          ...(entrega ? { entrega } : {}),
          observacao: observacaoDoPedidoDeAplicativo(
            pedido,
            contas.diferencaCentavos,
          ),
          itens: pedido.itens.map((i) => ({
            produtoId: i.produtoId,
            quantidade: i.quantidade,
            opcoes: i.opcoes,
            observacao: observacaoDoItem(i.observacao ?? ""),
          })),
          descontoCentavos: contas.descontoCentavos,
          taxaCentavos: contas.taxaCentavos,
          ...pagamentoDaVenda(pedido.pagamento, pedido.totalCentavos),
        });
        if (!dados.success) throw new Recusa(MOTIVO_FORMATO);

        const vendaId = await registrarVendaNaTransacao(
          tx,
          ctx,
          escopo,
          dados.data,
        );
        const venda = await tx.pdvVenda.findFirstOrThrow({
          where: { organizacaoId, unidadeId, id: vendaId },
          select: { totalCentavos: true },
        });
        if (venda.totalCentavos !== pedido.totalCentavos)
          throw new Recusa(MOTIVO_CONTAS);
        return { ok: true, ...(await numeroDaVenda(tx, escopo, vendaId)) };
      },
      { timeout: 20_000 },
    );
  } catch (erro) {
    // Chegar aqui significa que a transação foi desfeita: nada ficou gravado.
    if (erro instanceof Recusa) return { ok: false, motivo: erro.motivo };
    if (erro instanceof ErroPdv) return { ok: false, motivo: erro.message };
    if (erro instanceof SemPermissao)
      return { ok: false, motivo: MOTIVO_OPERADOR };
    if (erro instanceof z.ZodError)
      return { ok: false, motivo: MOTIVO_FORMATO };
    throw erro;
  }
}
async function numeroDaVenda(
  tx: Pick<typeof db, "pdvPedido">,
  { organizacaoId, unidadeId }: Escopo,
  vendaId: string,
) {
  const pedido = await tx.pdvPedido.findFirstOrThrow({
    where: { organizacaoId, unidadeId, vendaId },
    select: { numero: true },
  });
  return { vendaId, numero: pedido.numero };
}

const STATUS = new Set<string>([
  "AGENDADO",
  "COZINHA",
  "AGUARDANDO_COLETA",
  "SAIU_ENTREGA",
  "ENTREGUE",
  "CANCELADO",
]);
/** Situação operacional das vendas, para devolver o andamento. Só as do escopo. */
export async function situacoesDasVendas(
  { organizacaoId, unidadeId }: Escopo,
  vendaIds: string[],
): Promise<SituacaoDaVenda[]> {
  const ids = [...new Set(vendaIds)].slice(0, 200);
  if (!ids.length) return [];
  const pedidos = await db.pdvPedido.findMany({
    where: { organizacaoId, unidadeId, vendaId: { in: ids } },
    select: {
      vendaId: true,
      status: true,
      venda: { select: { status: true, motivoCancelamento: true } },
    },
  });
  return pedidos.flatMap((p): SituacaoDaVenda[] => {
    const status = p.venda?.status === "CANCELADA" ? "CANCELADO" : p.status;
    if (!p.vendaId || !STATUS.has(status)) return [];
    return [
      {
        vendaId: p.vendaId,
        status: status as SituacaoDaVenda["status"],
        motivoCancelamento: p.venda?.motivoCancelamento ?? null,
      },
    ];
  });
}

/** A foto pertence à vitrine desta unidade? (para a rota pública de fotos dos aplicativos) */
export async function fotoDaVitrineDaUnidade(
  { organizacaoId, unidadeId }: Escopo,
  arquivoId: string,
): Promise<boolean> {
  if (!arquivoId) return false;
  const uso = await db.pdvVitrine.count({
    where: { organizacaoId, unidadeId, arquivoId },
  });
  return uso > 0;
}
