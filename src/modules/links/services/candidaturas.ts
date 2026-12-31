import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  apagarBytes,
  guardarCurriculo,
  lerCurriculo,
} from "@/server/curriculo-privado";
import { db } from "@/server/db";
import {
  LIMITES_CANDIDATURA,
  tipoDoCurriculo,
  validarCandidatura,
  type DadosDaCandidatura,
} from "../pagina/candidaturas";
import { STATUS_CANDIDATURA, type StatusDaCandidatura } from "../pagina/equipe";
import { soDigitos } from "../pagina/reservas";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";

export class CandidaturaRecusada extends ErroLinks {
  constructor(
    readonly campo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "CandidaturaRecusada";
  }
}

export async function receberCandidatura(
  pagina: EscopoLinks & { cfg: ConfiguracaoDoSite },
  dados: DadosDaCandidatura,
  curriculo: Uint8Array | null,
) {
  const { vagas, lojas } = pagina.cfg;
  if (!vagas?.ativa)
    throw new CandidaturaRecusada(
      "vagas",
      "As candidaturas estão fechadas no momento.",
    );
  const erro = validarCandidatura(dados, vagas.cargos, vagas.turnos);
  if (erro) throw new CandidaturaRecusada(erro.campo, erro.mensagem);
  let guardado: Awaited<ReturnType<typeof guardarCurriculo>> | null = null;
  if (curriculo?.length) {
    if (curriculo.length > LIMITES_CANDIDATURA.arquivoBytes)
      throw new CandidaturaRecusada("curriculo", "O currículo passa de 5 MB.");
    const tipo = tipoDoCurriculo(curriculo);
    if (!tipo)
      throw new CandidaturaRecusada(
        "curriculo",
        "Envie o currículo em PDF ou Word.",
      );
    guardado = await guardarCurriculo(curriculo, tipo);
  }
  const escopo = {
    organizacaoId: pagina.organizacaoId,
    unidadeId: pagina.unidadeId,
  };
  try {
    await db.$transaction(async (tx) => {
      const { id } = await tx.linksCandidatura.create({
        data: {
          ...escopo,
          nome: dados.nome.trim(),
          telefone: soDigitos(dados.telefone),
          email: dados.email,
          bairro: dados.bairro,
          cargos: dados.cargos,
          turnos: dados.turnos,
          lojaId: lojas.some((l) => l.id === dados.lojaId)
            ? dados.lojaId
            : null,
          fimDeSemana: dados.fimDeSemana,
          transporte: dados.transporte,
          experiencia: dados.experiencia,
          motivo: dados.motivo,
          consentimento: vagas.consentimento,
        },
      });
      if (guardado) {
        const arquivo = await guardado.registrar(tx, {
          ...escopo,
          candidaturaId: id,
        });
        await tx.linksCandidatura.update({
          where: { id },
          data: { curriculoId: arquivo.id },
        });
      }
    });
  } catch (e) {
    await guardado?.apagar();
    throw e;
  }
}

const auditar = (
  ctx: ContextoSessao,
  escopo: EscopoLinks,
  entidadeId: string,
  acao: "ALTEROU" | "EXCLUIU" | "ACESSOU",
  valoresDepois?: Record<string, string>,
) => ({
  data: {
    ...escopo,
    usuarioId: ctx.usuario.id,
    entidade: "LinksCandidatura",
    entidadeId,
    acao,
    valoresDepois,
  },
});

export async function listarCandidaturas(
  ctx: ContextoSessao,
  status?: StatusDaCandidatura,
) {
  const escopo = await exigirEscopo(ctx, "links.candidaturas");
  const [lista, grupos] = await Promise.all([
    db.linksCandidatura.findMany({
      where: { ...escopo, status },
      orderBy: { criadoEm: "desc" },
      take: 200,
    }),
    db.linksCandidatura.groupBy({
      by: ["status"],
      where: escopo,
      _count: { _all: true },
    }),
  ]);
  return {
    lista,
    totais: Object.fromEntries(grupos.map((g) => [g.status, g._count._all])),
  };
}

export async function mudarCandidatura(
  ctx: ContextoSessao,
  id: string,
  para: string,
) {
  const escopo = await exigirEscopo(ctx, "links.candidaturas");
  if (!(STATUS_CANDIDATURA as readonly string[]).includes(para))
    throw new ErroLinks("Situação inválida.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.linksCandidatura.updateMany({
      where: { ...escopo, id },
      data: { status: para },
    });
    if (!count) throw new ErroLinks("Candidatura não encontrada.");
    await tx.auditoria.create(
      auditar(ctx, escopo, id, "ALTEROU", { status: para }),
    );
  });
}

/** Apaga de vez, com o currículo: é como se atende a quem pede para sair. */
export async function excluirCandidatura(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "links.candidaturas");
  const caminho = await db.$transaction(async (tx) => {
    const c = await tx.linksCandidatura.findFirst({ where: { ...escopo, id } });
    if (!c) throw new ErroLinks("Candidatura não encontrada.");
    await tx.linksCandidatura.delete({ where: { id } });
    await tx.auditoria.create(auditar(ctx, escopo, id, "EXCLUIU"));
    return c.curriculoId
      ? (await tx.arquivo.delete({ where: { id: c.curriculoId } })).caminho
      : null;
  });
  if (caminho) await apagarBytes(caminho);
}

export async function abrirCurriculo(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "links.candidaturas");
  const c = await db.linksCandidatura.findFirst({ where: { ...escopo, id } });
  const arquivo =
    c?.curriculoId &&
    (await db.arquivo.findFirst({ where: { ...escopo, id: c.curriculoId } }));
  const bytes = arquivo && (await lerCurriculo(arquivo.caminho));
  if (!c || !arquivo || !bytes) return null;
  await db.auditoria.create(
    auditar(ctx, escopo, id, "ACESSOU", { curriculo: "aberto" }),
  );
  // O nome do arquivo é montado aqui, só com letras e números do nome da pessoa.
  const pessoa =
    c.nome
      .normalize("NFD")
      .replace(/[^A-Za-z0-9 ]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 40) || "candidato";
  return {
    bytes,
    tipo: arquivo.tipo,
    nome: `curriculo-${pessoa}.${arquivo.caminho.split(".").pop()}`,
  };
}
