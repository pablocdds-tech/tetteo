import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { relogioLocal } from "../pagina/horarios";
import {
  codigoDoParceiro,
  codigoReservado,
  lerPeriodo,
  resumir,
  ROTULO_ORIGEM,
} from "../pagina/numeros";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { consultarConteudo } from "./conteudo";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";

const LIMITE = 100;

export const codigosDosParceiros = async (escopo: EscopoLinks) =>
  (
    await db.linksParceiro.findMany({
      where: { ...escopo, arquivadoEm: null },
      select: { codigo: true },
    })
  ).map((p) => p.codigo);

/** As somas de um período, sem nome nenhum. */
export const somarPeriodo = async (
  escopo: EscopoLinks,
  { de, ate }: { de: string; ate: string },
) =>
  resumir(
    (
      await db.linksContagem.groupBy({
        by: ["evento", "origem", "item"],
        where: { ...escopo, dia: { gte: de, lte: ate } },
        _sum: { total: true },
      })
    ).map((s) => ({ ...s, total: s._sum.total ?? 0 })),
  );

export async function consultarNumeros(
  ctx: ContextoSessao,
  pedido: { dias?: string; de?: string; ate?: string },
  agora = new Date(),
) {
  const escopo = await exigirEscopo(ctx);
  const { cfg } = await consultarConteudo(ctx);
  const periodo = lerPeriodo(
    pedido,
    relogioLocal(agora, cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza").data,
  );
  const [atual, anterior, parceiros, pagina] = await Promise.all([
    somarPeriodo(escopo, periodo),
    somarPeriodo(escopo, periodo.antes),
    db.linksParceiro.findMany({
      where: escopo,
      orderBy: { criadoEm: "asc" },
      select: { id: true, codigo: true, nome: true, arquivadoEm: true },
    }),
    db.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
      select: { conteudo: true },
    }),
  ]);
  const nomes = new Map<string, string>([
    ...parceiros.map((p): [string, string] => [`p:${p.codigo}`, p.nome]),
    ...Object.entries(ROTULO_ORIGEM),
  ]);
  // O rascunho pode já ter tirado um item que o cliente ainda vê, e o contrário.
  const noAr = pagina?.conteudo as ConfiguracaoDoSite | undefined;
  const itens = new Map<string, string>(
    [noAr, cfg].flatMap((c) =>
      [...(c?.vitrine?.itens ?? []), ...(c?.botoes ?? [])].map(
        (i): [string, string] => [i.id, i.titulo],
      ),
    ),
  );
  return {
    periodo,
    atual: {
      ...atual,
      origens: atual.origens.map((o) => ({
        ...o,
        nome: nomes.get(o.origem) ?? o.origem,
      })),
      itens: atual.itens.map((i) => ({
        id: `${i.evento} ${i.item}`,
        nome: itens.get(i.item) ?? "Item que saiu da página",
        onde: i.evento === "highlight_click" ? "Vitrine" : "Botão",
        total: i.total,
      })),
    },
    anterior,
    parceiros: parceiros.filter((p) => !p.arquivadoEm),
  };
}

export async function criarParceiro(ctx: ContextoSessao, nomeDado: string) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const nome = nomeDado.trim().slice(0, 60);
  const codigo = codigoDoParceiro(nome);
  if (!nome) throw new ErroLinks("Escreva o nome de quem vai divulgar.");
  if (codigoReservado(codigo))
    throw new ErroLinks("Use um nome mais específico, com letras ou números.");
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links-parceiros:${escopo.organizacaoId}:${escopo.unidadeId}`},0))`;
    const atuais = await tx.linksParceiro.findMany({
      where: escopo,
      select: { id: true, codigo: true, arquivadoEm: true },
    });
    const igual = atuais.find((p) => p.codigo === codigo);
    if (igual && !igual.arquivadoEm)
      throw new ErroLinks("Já existe um link com esse nome.");
    if (atuais.filter((p) => !p.arquivadoEm).length >= LIMITE)
      throw new ErroLinks(`No máximo ${LIMITE} links. Encerre um antes.`);
    // Quem volta reaproveita o link antigo, com os números que já tinha.
    const { id } = igual
      ? await tx.linksParceiro.update({
          where: { id: igual.id },
          data: { nome, arquivadoEm: null },
        })
      : await tx.linksParceiro.create({ data: { ...escopo, codigo, nome } });
    await tx.auditoria.create({
      data: {
        ...escopo,
        usuarioId: ctx.usuario.id,
        entidade: "LinksParceiro",
        entidadeId: id,
        acao: igual ? "ALTEROU" : "CRIOU",
        valoresDepois: { codigo, nome },
      },
    });
  });
}

export async function encerrarParceiro(
  ctx: ContextoSessao,
  id: string,
  agora = new Date(),
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const { count } = await db.linksParceiro.updateMany({
    where: { ...escopo, id, arquivadoEm: null },
    data: { arquivadoEm: agora },
  });
  if (!count) throw new ErroLinks("Esse link não existe mais.");
  await db.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade: "LinksParceiro",
      entidadeId: id,
      acao: "ALTEROU",
      valoresDepois: { arquivadoEm: agora.toISOString() },
    },
  });
}
