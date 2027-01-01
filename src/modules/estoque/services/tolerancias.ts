import type { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";

import {
  chaveDaCategoria,
  temRegra,
  type Tolerancia,
  type ToleranciasProprias,
} from "../schemas/conferencia";
import { lerTolerancia, type ToleranciaDigitada } from "../schemas/tolerancia";

/**
 * AS TOLERÂNCIAS POR INSUMO E POR CATEGORIA.
 *
 * A tolerância da contagem (e da rotina) é uma régua só para a folha
 * inteira: 5% serve para a farinha e é um absurdo para o filé. Aqui se
 * cadastra a régua de um insumo ou de uma categoria, que passa na frente —
 * insumo > categoria > contagem (`toleranciaDoItem`, em
 * `schemas/conferencia.ts`).
 *
 * São da ORGANIZAÇÃO, como o insumo e a categoria. Cadastrar exige
 * `estoque.conferir`: é a régua de quem aprova, e quem conta não deveria
 * poder alargá-la.
 */

type Cliente = Prisma.TransactionClient | typeof db;

const paraRegra = (linha: {
  toleranciaBps: number | null;
  toleranciaCentavos: number | null;
  toleranciaMilesimos: number | null;
}): Tolerancia => ({
  bps: linha.toleranciaBps,
  centavos: linha.toleranciaCentavos,
  milesimos: linha.toleranciaMilesimos,
});

/**
 * Todas as tolerâncias próprias da organização, no formato que `conferir`
 * recebe. É a MESMA leitura para a tela de conferência e para a aprovação —
 * aceita a transação de quem aprova, para a régua lida ser a do instante.
 */
export async function carregarToleranciasProprias(
  cliente: Cliente,
  organizacaoId: string,
): Promise<ToleranciasProprias> {
  const linhas = await cliente.toleranciaDeContagem.findMany({
    where: { organizacaoId },
    select: {
      insumoId: true,
      categoria: true,
      toleranciaBps: true,
      toleranciaCentavos: true,
      toleranciaMilesimos: true,
    },
  });

  const proprias: ToleranciasProprias = { porInsumo: {}, porCategoria: {} };
  for (const linha of linhas) {
    const regra = paraRegra(linha);
    if (!temRegra(regra)) continue;
    if (linha.insumoId) proprias.porInsumo[linha.insumoId] = regra;
    else if (linha.categoria) {
      proprias.porCategoria[chaveDaCategoria(linha.categoria)] = regra;
    }
  }
  return proprias;
}

export type ToleranciaCadastrada = Tolerancia & { milesimos: number | null };

export type ToleranciasDaOrganizacao = {
  categorias: {
    categoria: string;
    insumos: number;
    tolerancia: ToleranciaCadastrada | null;
  }[];
  insumos: {
    insumoId: string;
    nome: string;
    categoria: string | null;
    unidade: string;
    tolerancia: ToleranciaCadastrada;
  }[];
};

/** O cadastro inteiro: cada categoria com a sua régua, e os insumos que têm a própria. */
export async function listarTolerancias(
  contexto: ContextoSessao,
): Promise<ToleranciasDaOrganizacao> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");

  const [insumos, linhas] = await Promise.all([
    db.insumo.findMany({
      where: {
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
        ativo: true,
      },
      select: {
        id: true,
        nome: true,
        categoria: true,
        unidadeMedida: true,
        unidadeRotulo: true,
      },
      orderBy: { nome: "asc" },
    }),
    db.toleranciaDeContagem.findMany({
      where: { organizacaoId: contexto.organizacao.id },
    }),
  ]);

  const regraDaCategoria = new Map<string, ToleranciaCadastrada>();
  const regraDoInsumo = new Map<string, ToleranciaCadastrada>();
  for (const linha of linhas) {
    const regra = {
      bps: linha.toleranciaBps,
      centavos: linha.toleranciaCentavos,
      milesimos: linha.toleranciaMilesimos,
    };
    if (!temRegra(regra)) continue;
    if (linha.insumoId) regraDoInsumo.set(linha.insumoId, regra);
    else if (linha.categoria) {
      regraDaCategoria.set(chaveDaCategoria(linha.categoria), regra);
    }
  }

  // As categorias saem do cadastro dos insumos: é texto livre lá, então a
  // lista é "as que existem hoje", com o nome como aparece no primeiro insumo.
  const categorias = new Map<string, { categoria: string; insumos: number }>();
  for (const insumo of insumos) {
    const nome = insumo.categoria?.trim();
    if (!nome) continue;
    const chave = chaveDaCategoria(nome);
    const atual = categorias.get(chave) ?? { categoria: nome, insumos: 0 };
    atual.insumos += 1;
    categorias.set(chave, atual);
  }

  return {
    categorias: [...categorias.entries()]
      .map(([chave, c]) => ({
        ...c,
        tolerancia: regraDaCategoria.get(chave) ?? null,
      }))
      .sort((a, b) => a.categoria.localeCompare(b.categoria, "pt-BR")),
    insumos: insumos
      .filter((i) => regraDoInsumo.has(i.id))
      .map((i) => ({
        insumoId: i.id,
        nome: i.nome,
        categoria: i.categoria,
        unidade: i.unidadeRotulo ?? i.unidadeMedida,
        tolerancia: regraDoInsumo.get(i.id)!,
      })),
  };
}

/** A régua de um insumo e a da categoria dele — para a ficha do insumo. */
export async function toleranciaDoInsumo(
  contexto: ContextoSessao,
  insumoId: string,
): Promise<{
  propria: ToleranciaCadastrada | null;
  daCategoria: ToleranciaCadastrada | null;
} | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");

  const insumo = await db.insumo.findFirst({
    where: {
      id: insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: { categoria: true },
  });
  if (!insumo) return null;

  const proprias = await carregarToleranciasProprias(
    db,
    contexto.organizacao.id,
  );
  const completar = (t: Tolerancia | undefined) =>
    t ? { ...t, milesimos: t.milesimos ?? null } : null;
  return {
    propria: completar(proprias.porInsumo[insumoId]),
    daCategoria: completar(
      insumo.categoria
        ? proprias.porCategoria[chaveDaCategoria(insumo.categoria)]
        : undefined,
    ),
  };
}

export type AlvoDaTolerancia = { insumoId: string } | { categoria: string };

/**
 * Grava a régua de um insumo ou de uma categoria.
 *
 * Os três campos vazios APAGAM a linha: "sem tolerância própria" é a ausência
 * da regra, e o item volta a seguir o nível de baixo.
 */
export async function salvarTolerancia(
  contexto: ContextoSessao,
  alvo: AlvoDaTolerancia,
  digitada: ToleranciaDigitada,
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("definir tolerâncias de contagem");
  }
  const organizacaoId = contexto.organizacao.id;

  const lida = lerTolerancia(digitada);
  if (!lida.ok) throw new Error(lida.erro);
  const regra = lida.tolerancia;

  let onde:
    | { organizacaoId: string; insumoId: string }
    | { organizacaoId: string; categoria: string };
  let entidadeId: string;

  if ("insumoId" in alvo) {
    const insumo = await db.insumo.findFirst({
      where: { id: alvo.insumoId, organizacaoId, excluidoEm: null },
      select: { id: true },
    });
    if (!insumo) throw new Error("Insumo não encontrado.");
    onde = { organizacaoId, insumoId: insumo.id };
    entidadeId = insumo.id;
  } else {
    // A categoria precisa existir em algum insumo da organização, e é
    // gravada como está no cadastro — a comparação ignora maiúsculas.
    const pedida = chaveDaCategoria(alvo.categoria);
    const existentes = await db.insumo.findMany({
      where: { organizacaoId, excluidoEm: null, categoria: { not: null } },
      select: { categoria: true },
      distinct: ["categoria"],
    });
    const achada = existentes.find(
      (i) => chaveDaCategoria(i.categoria!) === pedida,
    );
    if (!achada) throw new Error("Categoria não encontrada.");
    // Uma linha antiga gravada com outra caixa ("Queijos" × "queijos") é a
    // mesma categoria: vale a que já existe.
    const ja = (
      await db.toleranciaDeContagem.findMany({
        where: { organizacaoId, insumoId: null },
        select: { categoria: true },
      })
    ).find((t) => t.categoria && chaveDaCategoria(t.categoria) === pedida);
    const categoria = ja?.categoria ?? achada.categoria!.trim();
    onde = { organizacaoId, categoria };
    entidadeId = categoria;
  }

  const anterior = await db.toleranciaDeContagem.findFirst({ where: onde });
  const antes = anterior
    ? {
        bps: anterior.toleranciaBps,
        centavos: anterior.toleranciaCentavos,
        milesimos: anterior.toleranciaMilesimos,
      }
    : null;

  await db.$transaction(async (tx) => {
    if (!temRegra(regra)) {
      await tx.toleranciaDeContagem.deleteMany({ where: onde });
    } else {
      const dados = {
        toleranciaBps: regra.bps,
        toleranciaCentavos: regra.centavos,
        toleranciaMilesimos: regra.milesimos ?? null,
        atualizadoPorId: contexto.usuario.id,
      };
      if (anterior) {
        await tx.toleranciaDeContagem.update({
          where: { id: anterior.id },
          data: dados,
        });
      } else {
        await tx.toleranciaDeContagem.create({ data: { ...onde, ...dados } });
      }
    }
    // Mudar a régua muda o que trava uma aprovação: fica escrito quem mudou.
    await tx.auditoria.create({
      data: {
        organizacaoId,
        unidadeId: contexto.unidadeAtiva?.id ?? null,
        usuarioId: contexto.usuario.id,
        entidade: "ToleranciaDeContagem",
        entidadeId,
        acao: anterior ? (temRegra(regra) ? "ALTEROU" : "EXCLUIU") : "CRIOU",
        valoresAntes: antes ?? undefined,
        valoresDepois: temRegra(regra)
          ? {
              alvo: "insumoId" in alvo ? "insumo" : "categoria",
              bps: regra.bps,
              centavos: regra.centavos,
              milesimos: regra.milesimos ?? null,
            }
          : undefined,
      },
    });
  });
}
