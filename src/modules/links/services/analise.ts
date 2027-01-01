import type { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import { gerarJson } from "@/server/ia/gerar-json";
import {
  dadosParaIA,
  diagnosticar,
  esquemaDaIA,
  INSTRUCAO_DA_IA,
  juntar,
  type Analise,
} from "../pagina/analise";
import { relogioLocal } from "../pagina/horarios";
import { lerPeriodo } from "../pagina/numeros";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { googleDaPagina } from "./conexoes";
import { consultarConteudo } from "./conteudo";
import { consultarEntrega } from "./entrega";
import { ErroLinks, exigirEscopo } from "./escopo";
import { somarPeriodo } from "./numeros";

/** Cada análise com IA custa: o limite impede gasto por toque repetido. */
export const LIMITE_POR_DIA = 10;
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonObject;

export async function listarAnalises(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx);
  const linhas = await db.linksAnalise.findMany({
    where: escopo,
    orderBy: { criadaEm: "desc" },
    take: 10,
  });
  return linhas.map((l) => ({
    id: l.id,
    de: l.de,
    ate: l.ate,
    nota: l.nota,
    criadaEm: l.criadaEm,
    pedidaPorNome: l.pedidaPorNome,
    resultado: l.resultado as unknown as Analise,
  }));
}

export async function analisarPagina(
  ctx: ContextoSessao,
  agora = new Date(),
  escrever: typeof gerarJson = gerarJson,
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const [{ cfg: rascunho }, entrega, pagina] = await Promise.all([
    consultarConteudo(ctx),
    consultarEntrega(ctx),
    db.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
      select: { conteudo: true, publicada: true },
    }),
  ]);
  // No ar, o que importa é o que o cliente vê; antes disso, o que está montado.
  const cfg = pagina?.publicada
    ? (pagina.conteudo as unknown as ConfiguracaoDoSite)
    : rascunho;
  const periodo = lerPeriodo(
    { dias: "30" },
    relogioLocal(agora, cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza").data,
  );
  const [atual, anterior] = await Promise.all([
    somarPeriodo(escopo, periodo),
    somarPeriodo(escopo, periodo.antes),
  ]);
  const diagnostico = diagnosticar({
    cfg,
    publicada: !!pagina?.publicada,
    entrega,
    atual,
    anterior,
    agora,
    comGoogle: !!(await googleDaPagina(escopo)),
  });
  const dados = dadosParaIA(diagnostico, atual, anterior, {
    de: periodo.de,
    ate: periodo.ate,
  });

  // Grava antes de chamar a IA: conta no limite e, se ela falhar, as regras ficam.
  const { id } = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links-analise:${escopo.organizacaoId}:${escopo.unidadeId}`},0))`;
    const hoje = await tx.linksAnalise.count({
      where: {
        ...escopo,
        criadaEm: { gte: new Date(agora.getTime() - 86_400_000) },
      },
    });
    if (hoje >= LIMITE_POR_DIA)
      throw new ErroLinks(
        `São no máximo ${LIMITE_POR_DIA} análises em 24 horas. Tente mais tarde.`,
      );
    return tx.linksAnalise.create({
      data: {
        ...escopo,
        de: periodo.de,
        ate: periodo.ate,
        nota: diagnostico.nota,
        resultado: json(juntar(diagnostico, dados, null)),
        pedidaPorNome: ctx.usuario.nome,
        criadaEm: agora,
      },
      select: { id: true },
    });
  });
  // Sem nada a corrigir, não há o que explicar: a IA só teria como inventar.
  if (!diagnostico.achados.length) return { porIA: null };
  const ia = await escrever({
    instrucao: INSTRUCAO_DA_IA,
    dados,
    esquema: esquemaDaIA,
  });
  if (!ia) return { porIA: false };
  await db.linksAnalise.update({
    where: { id },
    data: { resultado: json(juntar(diagnostico, dados, ia)) },
  });
  return { porIA: true };
}
