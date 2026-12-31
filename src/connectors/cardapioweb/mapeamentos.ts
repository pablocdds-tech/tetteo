import { z } from "zod";
import { db } from "@/server/db";
import { acessoDoRecebimentoCw } from "./acesso";
import { ErroCw } from "./config";
import type { EscopoCw } from "./seguranca";

export const FORMAS_PDV_CW = ["DINHEIRO", "PIX", "CREDITO", "DEBITO"] as const;
/** Sugestão pelo tipo informado pelo fornecedor. Nunca é aplicada sozinha. */
const SUGESTAO: Record<string, (typeof FORMAS_PDV_CW)[number]> = {
  money: "DINHEIRO",
  pix: "PIX",
  credit_card: "CREDITO",
  debit_card: "DEBITO",
};

const cadastros = z.object({
  pagamentos: z
    .array(z.object({ id: z.number(), nome: z.string(), tipo: z.string() }))
    .default([]),
  entregadores: z
    .array(z.object({ id: z.number(), nome: z.string(), ativo: z.boolean() }))
    .default([]),
});
export type CadastrosCw = z.infer<typeof cadastros>;
export function cadastrosGravadosCw(valor: unknown): CadastrosCw {
  const lido = cadastros.safeParse(valor ?? {});
  return lido.success ? lido.data : { pagamentos: [], entregadores: [] };
}

async function recebimento(scope: EscopoCw, id: string) {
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
  return row;
}

/** Lê formas de pagamento e, com OAuth e permissão, os entregadores. Só leitura. */
export async function atualizarCadastrosCw(scope: EscopoCw, id: string) {
  const row = await recebimento(scope, id);
  const acesso = await acessoDoRecebimentoCw(row);
  const pagamentos = await acesso.client.metodosPagamento(acesso.token);
  const entregadores: CadastrosCw["entregadores"] = [];
  if (acesso.oauth && acesso.escopos.has("drivers"))
    for (let pagina = 1; pagina <= 10; pagina++) {
      const lote = await acesso.client.entregadores(acesso.token, pagina);
      entregadores.push(
        ...lote.data.map((e) => ({
          id: e.id,
          nome: e.name,
          ativo: e.status === "active",
        })),
      );
      if (pagina >= lote.meta.total_pages) break;
    }
  await db.$transaction(async (tx) => {
    await tx.cardapioWebRecebimento.update({
      where: { id: row.id },
      data: {
        cadastros: {
          pagamentos: pagamentos.map((p) => ({
            id: p.id,
            nome: p.name,
            tipo: p.kind,
          })),
          entregadores,
        },
        cadastrosEm: new Date(),
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebRecebimento",
        entidadeId: row.id,
        acao: "ALTEROU",
        valoresDepois: {
          estado: "CADASTROS_LIDOS",
          pagamentos: pagamentos.length,
          entregadores: entregadores.length,
        },
      },
    });
  });
}

/** Cria, troca ou remove (idExterno nulo) um vínculo do de-para. */
export async function salvarMapeamentoCw(
  scope: EscopoCw,
  id: string,
  tipo: string,
  chaveInterna: string,
  idExterno: number | null,
) {
  const row = await recebimento(scope, id);
  if (tipo !== "PAGAMENTO" && tipo !== "ENTREGADOR")
    throw new ErroCw("mapeamento", "Tipo de vínculo inválido.");
  const lidos = cadastrosGravadosCw(row.cadastros);
  const lista = tipo === "PAGAMENTO" ? lidos.pagamentos : lidos.entregadores;
  const externo = lista.find((e) => e.id === idExterno);
  if (idExterno !== null && !externo)
    throw new ErroCw(
      "mapeamento",
      "Esse cadastro não está na última leitura da Cardápio Web. Atualize a lista.",
    );
  if (
    tipo === "PAGAMENTO"
      ? !(FORMAS_PDV_CW as readonly string[]).includes(chaveInterna)
      : !(await db.pdvEntregador.findFirst({
          where: {
            id: chaveInterna,
            organizacaoId: scope.organizacaoId,
            unidadeId: scope.unidadeId,
          },
          select: { id: true },
        }))
  )
    throw new ErroCw("mapeamento", "Cadastro do Tetteo não encontrado.");
  const chave = {
    organizacaoId: scope.organizacaoId,
    unidadeId: scope.unidadeId,
    ambiente: row.ambiente,
    merchantId: row.merchantId,
    tipo,
    chaveInterna,
  };
  await db.$transaction(async (tx) => {
    const unica = {
      organizacaoId_unidadeId_ambiente_merchantId_tipo_chaveInterna: chave,
    };
    if (externo)
      await tx.cardapioWebMapeamento.upsert({
        where: unica,
        create: {
          ...chave,
          idExterno: externo.id,
          nomeExterno: externo.nome,
          criadoPorId: scope.usuarioId,
        },
        update: { idExterno: externo.id, nomeExterno: externo.nome },
      });
    else await tx.cardapioWebMapeamento.deleteMany({ where: chave });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebMapeamento",
        entidadeId: `${tipo}:${chaveInterna}`,
        acao: externo ? "ALTEROU" : "EXCLUIU",
        valoresDepois: { tipo, idExterno: externo?.id ?? null },
      },
    });
  });
}

export async function painelMapeamentosCw(
  scope: EscopoCw,
  row: { id: string; ambiente: string; merchantId: number; cadastros: unknown },
) {
  const lidos = cadastrosGravadosCw(row.cadastros);
  const [mapas, entregadores, produtos, vinculados] = await Promise.all([
    db.cardapioWebMapeamento.findMany({
      where: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        ambiente: row.ambiente,
        merchantId: row.merchantId,
      },
    }),
    db.pdvEntregador.findMany({
      where: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        ativo: true,
      },
      select: { id: true, nome: true },
      orderBy: { nome: "asc" },
    }),
    db.pdvProduto.count({ where: { organizacaoId: scope.organizacaoId } }),
    db.pdvProduto.count({
      where: {
        organizacaoId: scope.organizacaoId,
        origem: { startsWith: "cardapioweb:" },
      },
    }),
  ]);
  const atual = (tipo: string, chave: string) =>
    mapas.find((m) => m.tipo === tipo && m.chaveInterna === chave)?.idExterno ??
    null;
  return {
    externos: lidos,
    formas: FORMAS_PDV_CW.map((forma) => ({
      forma,
      idExterno: atual("PAGAMENTO", forma),
      sugestao:
        lidos.pagamentos.find((p) => SUGESTAO[p.tipo] === forma)?.id ?? null,
    })),
    entregadores: entregadores.map((e) => ({
      ...e,
      idExterno: atual("ENTREGADOR", e.id),
    })),
    produtos: { total: produtos, vinculados },
  };
}
