import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import type { ProdutoExterno } from "@/lib/catalogo-externo";
import type { ImportacaoConferida, ItemConferido } from "../importacao-types";
import { ErroPdv } from "../schemas/erro";
import {
  planejarImportacao,
  type ItemImportacao,
  type ProdutoAtual,
} from "../schemas/importacao";
import { esquemaComplementos, esquemaGrupo } from "../schemas/venda";
import { exigirEscopo } from "./escopo";

type Transacao = Prisma.TransactionClient;

async function produtosAtuais(
  tx: Transacao,
  organizacaoId: string,
): Promise<ProdutoAtual[]> {
  const [fichas, configuracoes] = await Promise.all([
    // Também as desativadas e excluídas: o nome delas continua reservado.
    tx.fichaTecnica.findMany({
      where: { organizacaoId },
      select: {
        id: true,
        nome: true,
        tipo: true,
        ativo: true,
        excluidoEm: true,
        precoVenda: true,
      },
    }),
    tx.pdvProduto.findMany({ where: { organizacaoId } }),
  ]);
  const configs = new Map(configuracoes.map((c) => [c.fichaId, c]));
  return fichas.map((f) => {
    const config = configs.get(f.id);
    const grupos = esquemaGrupo.array().safeParse(config?.grupos ?? []);
    if (!grupos.success)
      throw new ErroPdv(
        `Confira os complementos de ${f.nome} no catálogo antes de importar.`,
      );
    return {
      fichaId: f.id,
      nome: f.nome,
      prato: f.tipo === "PRATO",
      ativo: f.ativo,
      excluido: f.excluidoEm !== null,
      precoCentavos:
        f.precoVenda === null ? null : Number(f.precoVenda.mul(100).toFixed(0)),
      origem: config?.origem ?? null,
      grupos: grupos.data,
    };
  });
}

/** Resume o efeito do item: se algo mudar entre conferir e gravar, ela muda. */
const assinar = (item: ItemImportacao) =>
  createHash("sha256").update(JSON.stringify(item)).digest("hex");

export async function conferirImportacao(
  tx: Transacao,
  ctx: ContextoSessao,
  externos: ProdutoExterno[],
): Promise<ImportacaoConferida> {
  const { organizacaoId } = await exigirEscopo(ctx, "pdv.configurar");
  const plano = planejarImportacao(
    externos,
    await produtosAtuais(tx, organizacaoId),
  );
  return {
    sairam: plano.sairam,
    itens: plano.itens.map((i) => ({ ...i, assinatura: assinar(i) })),
  };
}

/**
 * Refaz a conferência dentro da transação e devolve só o que foi escolhido.
 *
 * O navegador manda quais itens a pessoa marcou e a assinatura do que ela viu,
 * nunca o que gravar. Preço ou cadastro diferente do conferido é recusado.
 */
export async function prepararImportacaoNaTransacao(
  tx: Transacao,
  ctx: ContextoSessao,
  externos: ProdutoExterno[],
  escolhidos: { origem: string; assinatura: string }[],
): Promise<ItemConferido[]> {
  const { organizacaoId } = await exigirEscopo(ctx, "pdv.configurar");
  // Duas importações ao mesmo tempo criariam o mesmo produto duas vezes.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pdv-importacao:${organizacaoId}`},0))`;
  const { itens } = await conferirImportacao(tx, ctx, externos);
  const porOrigem = new Map(itens.map((i) => [i.origem, i]));
  const unicos = new Map(escolhidos.map((e) => [e.origem, e.assinatura]));
  if (!unicos.size) throw new ErroPdv("Escolha pelo menos um produto.");
  return [...unicos].map(([origem, assinatura]) => {
    const item = porOrigem.get(origem);
    if (!item || item.situacao === "FORA" || item.assinatura !== assinatura)
      throw new ErroPdv(
        "O cardápio ou o cadastro mudou depois da conferência. Confira de novo antes de importar.",
      );
    return item;
  });
}

export async function gravarProdutosNaTransacao(
  tx: Transacao,
  ctx: ContextoSessao,
  produtos: { fichaId: string; item: ItemConferido }[],
) {
  const escopo = await exigirEscopo(ctx, "pdv.configurar");
  const { organizacaoId } = escopo;
  for (const { fichaId, item } of produtos) {
    const { grupos } = esquemaComplementos.parse({
      produtoId: fichaId,
      codigo: "",
      grupos: item.grupos,
    });
    const chave = { organizacaoId_fichaId: { organizacaoId, fichaId } };
    const antes = await tx.pdvProduto.findUnique({ where: chave });
    // O banco devolve as chaves do JSON em outra ordem; o esquema as reordena.
    const gravados = esquemaGrupo.array().safeParse(antes?.grupos);
    if (
      antes?.origem === item.origem &&
      JSON.stringify(gravados.data) === JSON.stringify(grupos)
    )
      continue;
    const config = await tx.pdvProduto.upsert({
      where: chave,
      create: { organizacaoId, fichaId, origem: item.origem, grupos },
      update: { origem: item.origem, grupos },
    });
    await tx.auditoria.create({
      data: {
        ...escopo,
        usuarioId: ctx.usuario.id,
        entidade: "PdvProduto",
        entidadeId: config.id,
        acao: antes ? "ALTEROU" : "CRIOU",
        valoresAntes: antes
          ? { origem: antes.origem, grupos: antes.grupos }
          : undefined,
        valoresDepois: { origem: item.origem, grupos },
      },
    });
  }
}
