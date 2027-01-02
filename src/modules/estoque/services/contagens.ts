import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { Prisma } from "@prisma/client";

import { emCustoExato, emMilesimos, emQuantidade } from "@/lib/exato";
import { formatarQuantidade } from "@/lib/numero";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import { conferir, type Tolerancia } from "../schemas/conferencia";
import type { DadosNovaContagem } from "../schemas/contagem";
import { unidadeBase } from "../schemas/conversao";
import { contouAContagem, exigirMotivo } from "../schemas/motivo";
import {
  classificarEdicoes,
  type ConflitoNaFolha,
  type EdicaoRecebida,
} from "../schemas/edicao-de-contagem";

import { saldosNoCorte } from "./saldo-no-corte";
import { carregarToleranciasProprias } from "./tolerancias";

/**
 * As regras da contagem de estoque.
 *
 * Componente não calcula nem decide — componente exibe. Toda regra que
 * importa mora aqui.
 *
 * Além das três invariantes que valem em todo o Tetteo (escopo, exclusão
 * lógica, auditoria), esta camada carrega uma quarta, própria do Estoque:
 * **contagem fechada não muda**. O CMV de uma semana encerrada é história, e
 * história que se reescreve sozinha não serve para decidir nada.
 *
 * O CAMINHO DE UMA CONTAGEM (janeiro de 2027):
 *
 *   quem conta   ABERTA ──enviar──▶ ENVIADA
 *   quem confere            ENVIADA ──aprovar──▶ FECHADA   (mexe no saldo)
 *                           ENVIADA ──pedir recontagem──▶ RECONTAGEM
 *   quem conta              RECONTAGEM ──enviar──▶ ENVIADA
 *
 * Contar e enviar moram em `folha.ts`; conferir, em `conferencia.ts`. Aqui
 * ficam abrir, aplicar e cancelar — e `fecharContagem`, que é a aprovação.
 */

/**
 * Estoque é físico. "A rede" não tem câmara fria, então não há o que contar
 * enquanto o usuário estiver olhando a rede inteira.
 */
export function exigirUnidade(contexto: ContextoSessao) {
  if (!contexto.unidadeAtiva) throw new ExigeUnidade();
  return contexto.unidadeAtiva;
}

export async function conferirUnidade(
  tx: Prisma.TransactionClient,
  contexto: ContextoSessao,
  unidadeId: string,
) {
  if (
    !contexto.unidadesVisiveis.some((u) => u.id === unidadeId) ||
    !(await tx.unidade.findFirst({
      where: {
        id: unidadeId,
        organizacaoId: contexto.organizacao.id,
        ativa: true,
        excluidoEm: null,
        organizacao: { ativa: true, excluidoEm: null },
      },
    }))
  )
    throw new SemPermissao("acessar esta unidade");
}

export async function listarContagens(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const contagens = await db.contagem.findMany({
    where: { unidadeId: unidade.id, canceladaEm: null },
    orderBy: { referencia: "desc" },
    include: {
      local: { select: { nome: true } },
      // `_count` traz só os números: a lista não precisa carregar cento e
      // vinte itens por linha para dizer "32 de 118".
      _count: { select: { itens: true } },
    },
  });

  // Quantos já foram contados, por contagem. Uma consulta só para todas —
  // fazer uma por linha seria o clássico problema de N+1.
  const contados = await db.contagemItem.groupBy({
    by: ["contagemId"],
    where: {
      contagem: { unidadeId: unidade.id, canceladaEm: null },
      quantidade: { not: null },
    },
    _count: { _all: true },
  });

  const porContagem = new Map(
    contados.map((c) => [c.contagemId, c._count._all]),
  );

  return contagens.map((c) => ({
    ...c,
    totalItens: c._count.itens,
    itensContados: porContagem.get(c.id) ?? 0,
  }));
}

export async function obterContagem(contexto: ContextoSessao, id: string) {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  return db.contagem.findFirst({
    // Busca SEMPRE com escopo: mesmo com o id certo, uma contagem de outra
    // unidade não aparece.
    where: { id, unidadeId: unidade.id },
    include: {
      local: { select: { id: true, nome: true } },
      itens: {
        include: {
          insumo: {
            select: {
              id: true,
              nome: true,
              categoria: true,
              unidadeMedida: true,
            },
          },
        },
      },
    },
  });
}

/** As categorias já usadas nos insumos — para escolher o escopo da contagem. */
export async function categoriasDeInsumos(contexto: ContextoSessao) {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");

  const linhas = await db.insumo.findMany({
    where: {
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
      ativo: true,
      categoria: { not: null },
    },
    select: { categoria: true },
    distinct: ["categoria"],
    orderBy: { categoria: "asc" },
  });

  return linhas.map((l) => l.categoria!).filter(Boolean);
}

/** O que a rotina decide sobre cada contagem que ela gera. */
export type RegrasDaContagem = {
  cega: boolean;
  responsavelId: string | null;
  conferenteId: string | null;
  prazoEm: Date | null;
  toleranciaBps: number | null;
  toleranciaCentavos: number | null;
};

/**
 * Abre uma contagem e já monta a folha.
 *
 * Os itens são congelados AGORA: se um insumo for cadastrado amanhã, ele não
 * entra numa contagem de ontem. Sem isso a folha mudaria debaixo de quem está
 * contando.
 */
export async function criarContagem(
  contexto: ContextoSessao,
  dados: DadosNovaContagem & {
    localId?: string | null;
    rotinaId?: string | null;
    /** Produtos escolhidos à mão. Quando vêm, a folha é exatamente eles. */
    insumoIds?: string[];
    /** As regras da rotina, congeladas na contagem. */
    regras?: RegrasDaContagem;
  },
) {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("abrir contagens");
  }
  const unidade = exigirUnidade(contexto);

  if (dados.localId) {
    const local = await db.localEstoque.findFirst({
      where: { id: dados.localId, unidadeId: unidade.id, ativo: true },
      select: { id: true },
    });
    if (!local) throw new Error("Lugar não encontrado nesta unidade.");
  }

  // A folha nasce do escopo. Com PRODUTOS escolhidos, é exatamente eles — a
  // rotina dos críticos do dia não pode arrastar a prateleira inteira. Com
  // LUGAR, entram os insumos que têm posição naquele lugar — é o que faz a
  // folha da praça ter vinte itens e não duzentos e trinta. Sem lugar, entra
  // o catálogo, filtrado por categoria.
  let insumoIds: string[];

  if (dados.insumoIds && dados.insumoIds.length > 0) {
    const insumos = await db.insumo.findMany({
      where: {
        id: { in: dados.insumoIds },
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
        ativo: true,
      },
      select: { id: true },
    });
    insumoIds = insumos.map((i) => i.id);
  } else if (dados.localId) {
    const posicoes = await db.posicaoEstoque.findMany({
      where: {
        localId: dados.localId,
        unidadeId: unidade.id,
        insumo: {
          excluidoEm: null,
          ativo: true,
          ...(dados.categorias.length > 0
            ? { categoria: { in: dados.categorias } }
            : {}),
        },
      },
      select: { insumoId: true },
    });
    insumoIds = posicoes.map((p) => p.insumoId);
  } else {
    const insumos = await db.insumo.findMany({
      where: {
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
        ativo: true,
        ...(dados.categorias.length > 0
          ? { categoria: { in: dados.categorias } }
          : {}),
      },
      select: { id: true },
      orderBy: { nome: "asc" },
    });
    insumoIds = insumos.map((i) => i.id);
  }

  if (insumoIds.length === 0) {
    throw new Error(
      dados.localId
        ? "Nenhum insumo cadastrado nesse lugar. Importe ou cadastre posições antes de contar."
        : "Nenhum insumo ativo nesse escopo. Cadastre insumos no Cardápio antes de contar.",
    );
  }

  const contagem = await db.contagem.create({
    data: {
      unidadeId: unidade.id,
      referencia: dados.referencia,
      descricao: dados.descricao || null,
      categorias: dados.categorias,
      localId: dados.localId ?? null,
      rotinaId: dados.rotinaId ?? null,
      abertaPorId: contexto.usuario.id,
      cega: dados.regras?.cega ?? true,
      responsavelId: dados.regras?.responsavelId ?? null,
      conferenteId: dados.regras?.conferenteId ?? null,
      prazoEm: dados.regras?.prazoEm ?? null,
      toleranciaBps: dados.regras?.toleranciaBps ?? null,
      toleranciaCentavos: dados.regras?.toleranciaCentavos ?? null,
      itens: {
        // Quantidade nasce NULA: ninguém contou ainda. Nascer zero afirmaria
        // que a câmara fria está vazia.
        createMany: { data: insumoIds.map((id) => ({ insumoId: id })) },
      },
    },
  });

  await registrarAuditoria(contexto, "CRIOU", contagem.id, null, {
    referencia: dados.referencia.toISOString(),
    descricao: dados.descricao ?? null,
    categorias: dados.categorias,
    localId: dados.localId ?? null,
    itens: insumoIds.length,
  });

  return contagem;
}

/**
 * Grava o que foi digitado na folha.
 *
 * Recebe só o que mudou. Chaves ausentes não são tocadas — salvar uma parte
 * da folha não pode apagar o resto.
 */
export async function salvarQuantidades(
  contexto: ContextoSessao,
  contagemId: string,
  edicoes: EdicaoRecebida[],
): Promise<{ salvos: number; conflitos: ConflitoNaFolha[] }> {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("preencher contagens");
  }
  const unidade = exigirUnidade(contexto);

  const contagem = await db.contagem.findFirst({
    where: { id: contagemId, unidadeId: unidade.id },
    select: {
      id: true,
      status: true,
      itens: {
        select: {
          insumoId: true,
          quantidade: true,
          contadoPorId: true,
          contadoEm: true,
          insumo: { select: { nome: true, unidadeMedida: true } },
        },
      },
    },
  });
  if (!contagem) throw new Error("Contagem não encontrada.");
  if (contagem.status !== "ABERTA") {
    throw new Error("Esta contagem já foi fechada e não aceita alterações.");
  }

  const noBanco = new Map(
    contagem.itens.map((i) => [
      i.insumoId,
      {
        quantidade: i.quantidade === null ? null : Number(i.quantidade),
        contadoPorId: i.contadoPorId,
        contadoEm: i.contadoEm,
      },
    ]),
  );

  // A regra de quem pode escrever o quê mora numa função pura, testada caso a
  // caso em `schemas/edicao-de-contagem.test.ts`.
  const { gravar, conflitos } = classificarEdicoes(edicoes, noBanco);

  const agora = new Date();
  const resultados =
    gravar.length === 0
      ? []
      : await db.$transaction(async (tx) => {
          await conferirUnidade(tx, contexto, unidade.id);
          await tx.$queryRaw`SELECT id FROM contagem WHERE id=${contagemId} AND "unidadeId"=${unidade.id} FOR UPDATE`;
          const atual = await tx.contagem.findFirst({
            where: { id: contagemId, unidadeId: unidade.id },
            select: { status: true },
          });
          if (atual?.status !== "ABERTA")
            throw new Error(
              "Esta contagem já foi fechada e não aceita alterações.",
            );
          const escritas = await Promise.all(
            gravar.map(({ insumoId, valor, base }) =>
              tx.contagemItem.updateMany({
                // A BASE vai no filtro. Se entre a leitura acima e esta escrita
                // uma terceira pessoa salvou, o filtro não casa, nada é gravado
                // e a linha vira conflito logo abaixo — em vez de sobrescrever.
                where: {
                  contagemId,
                  insumoId,
                  quantidade: base,
                  contagem: { status: "ABERTA" },
                },
                data: {
                  quantidade: valor,
                  contadoPorId: valor === null ? null : contexto.usuario.id,
                  contadoEm: valor === null ? null : agora,
                  // O número veio digitado inteiro: a marcação de "não
                  // localizado" deixou de ser verdade.
                  marcacao: null,
                },
              }),
            ),
          );
          // O total veio sem parcelas: a memória da conversão anterior não
          // explica mais este número, e mantê-la mostraria na conferência
          // uma conta que dá outro resultado.
          const gravados = gravar
            .filter((_, i) => escritas[i].count === 1)
            .map((g) => g.insumoId);
          if (gravados.length > 0) {
            await tx.contagemLancamento.deleteMany({
              where: { item: { contagemId, insumoId: { in: gravados } } },
            });
          }
          return escritas;
        });

  const perdidas = gravar.filter((_, i) => resultados[i]?.count === 0);

  if (perdidas.length > 0) {
    const relidas = await db.contagemItem.findMany({
      where: {
        contagemId,
        insumoId: { in: perdidas.map((p) => p.insumoId) },
      },
      select: {
        insumoId: true,
        quantidade: true,
        contadoPorId: true,
        contadoEm: true,
      },
    });
    for (const r of relidas) {
      conflitos.push({
        insumoId: r.insumoId,
        tentado: perdidas.find((p) => p.insumoId === r.insumoId)!.valor,
        noBanco: r.quantidade === null ? null : Number(r.quantidade),
        contadoPorId: r.contadoPorId,
        contadoEm: r.contadoEm,
      });
    }
  }

  // O nome, não o id. "Alguém mudou" não ajuda a decidir; "a Ana contou às
  // 10h05" diz com quem conferir.
  const ids = [
    ...new Set(
      conflitos.map((c) => c.contadoPorId).filter((id): id is string => !!id),
    ),
  ];
  const pessoas =
    ids.length === 0
      ? []
      : await db.usuario.findMany({
          where: { id: { in: ids } },
          select: { id: true, nome: true },
        });
  const nomePorId = new Map(pessoas.map((p) => [p.id, p.nome]));
  const insumoPorId = new Map(
    contagem.itens.map((i) => [i.insumoId, i.insumo]),
  );

  return {
    salvos: gravar.length - perdidas.length,
    conflitos: conflitos.map((c) => ({
      insumoId: c.insumoId,
      nome: insumoPorId.get(c.insumoId)?.nome ?? "Insumo",
      unidade: insumoPorId.get(c.insumoId)?.unidadeMedida ?? "",
      tentado: c.tentado,
      noBanco: c.noBanco,
      porQuem: c.contadoPorId ? (nomePorId.get(c.contadoPorId) ?? null) : null,
      quando: c.contadoEm ? c.contadoEm.toISOString() : null,
    })),
  };
}

/** O que quem confere decide sobre os casos que a contagem deixou em aberto. */
export type DecisoesDaAprovacao = {
  /**
   * Insumos marcados como NÃO LOCALIZADOS que o gerente decidiu baixar como
   * zero. Os demais continuam sem contagem — não achar não é prova de que
   * acabou, e só quem confere pode dizer que foi.
   */
  naoLocalizadosComoZero?: string[];
  /**
   * Por que quem contou está aprovando a própria contagem. Obrigatório nesse
   * caso, e só nele: aprovada por outra pessoa, o campo é ignorado.
   */
  motivoDaPropriaContagem?: string;
};

/**
 * APROVA a contagem e a aplica no saldo.
 *
 * O nome `fecharContagem` é o de sempre; o que mudou é quem chama. Antes,
 * quem contava fechava. Agora quem conta ENVIA, e fechar é o ato de quem
 * confere — por isso a permissão é `estoque.conferir`.
 *
 * É aqui que o custo é congelado. Se a mussarela subir semana que vem, o CMV
 * desta semana continua o mesmo — senão o passado se reescreveria sozinho a
 * cada compra.
 *
 * Itens sem contagem NÃO viram zero: ficam nulos e simplesmente não entram no
 * CMV. É a diferença entre "não contei" e "acabou".
 *
 * ---------------------------------------------------------------------------
 * TRÊS GARANTIAS, E O QUE CADA UMA EVITA.
 *
 * UMA VEZ SÓ. A contagem é travada no banco antes de qualquer leitura, e a
 * segunda requisição encontra `FECHADA` e sai sem fazer nada. Aprovar duas
 * vezes — clique duplo, rede ruim, duas pessoas — gera UM ajuste.
 *
 * TUDO OU NADA. Ajustes, saldo, custo e status mudam na mesma transação. Uma
 * falha no meio desfaz tudo: não existe contagem "meio aplicada".
 *
 * SÓ A DIFERENÇA. O saldo novo NÃO é o número contado — é o saldo de agora
 * mais a diferença que a contagem achou no instante do corte. Gravar o
 * contado por cima apagaria a nota que entrou e as pizzas que saíram entre a
 * contagem e a conferência:
 *
 *     havia 120 no corte, contaram 112  → a contagem achou −8
 *     depois do corte entraram 10       → o sistema diz 130
 *     aprovado                          → 130 − 8 = 122   (e não 112)
 * ---------------------------------------------------------------------------
 */
export async function fecharContagem(
  contexto: ContextoSessao,
  id: string,
  decisoes: DecisoesDaAprovacao = {},
) {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("aprovar contagens");
  }
  const unidade = exigirUnidade(contexto);
  const comoZero = new Set(decisoes.naoLocalizadosComoZero ?? []);

  return transacaoSerializavel(async (tx) => {
    await conferirUnidade(tx, contexto, unidade.id);
    await tx.$queryRaw`SELECT id FROM contagem WHERE id=${id} AND "unidadeId"=${unidade.id} FOR UPDATE`;
    const contagem = await tx.contagem.findFirst({
      where: { id, unidadeId: unidade.id },
      include: {
        itens: {
          select: {
            id: true,
            insumoId: true,
            quantidade: true,
            avariado: true,
            marcacao: true,
            recontar: true,
            justificativa: true,
            contadoPorId: true,
            insumo: {
              select: { nome: true, categoria: true, unidadeMedida: true },
            },
          },
        },
      },
    });
    if (!contagem) throw new Error("Contagem não encontrada.");
    if (contagem.status === "FECHADA") return;
    if (contagem.status === "CANCELADA") {
      throw new Error("Esta contagem foi cancelada.");
    }
    if (contagem.status === "RECONTAGEM") {
      throw new Error(
        "Esta contagem aguarda recontagem. Aprove depois que ela voltar, ou desista do pedido de recontagem.",
      );
    }

    // QUEM CONTOU PODE APROVAR, MAS DIZ POR QUÊ. Numa loja pequena é o turno
    // de domingo, e proibir faria a contagem ficar parada. O motivo escrito é
    // o que separa a exceção do costume, e fica no histórico da contagem.
    const contouEAprova = contouAContagem(contexto.usuario.id, contagem);
    const motivoDaPropriaContagem = contouEAprova
      ? exigirMotivo(
          decisoes.motivoDaPropriaContagem ?? "",
          "por que você está aprovando a própria contagem",
        )
      : null;

    /**
     * A CONTAGEM CORRIGE A POSIÇÃO — mas só quando ela sabe ONDE.
     *
     * Contar sem corrigir era fazer o trabalho e jogar fora o resultado: a
     * pessoa contava 12 kg e o sistema seguia afirmando 40.
     *
     * A correção só acontece na contagem de um LUGAR. Na contagem da loja
     * inteira o número contado é o total somado de várias prateleiras, e não há
     * como dizer quanto disso está na câmara fria e quanto no depósito —
     * escrever o total num lugar só criaria um saldo errado em dois lugares de
     * uma vez. A tela avisa; o CMV, que é o que importa, não depende disso.
     */
    const ajustaPosicao = contagem.localId !== null;
    const corte = contagem.corteEm ?? contagem.referencia;

    if (ajustaPosicao) {
      // CONTAGEM ANTIGA NÃO É APLICADA COMO SE FOSSE DE AGORA. Se já existe
      // uma contagem mais nova aplicada neste lugar, o saldo já foi corrigido
      // por um fato mais recente — aplicar esta por cima desfaria a correção.
      const maisNova = await tx.contagem.findFirst({
        where: {
          unidadeId: unidade.id,
          localId: contagem.localId,
          status: "FECHADA",
          canceladaEm: null,
          referencia: { gt: contagem.referencia },
        },
        select: { referencia: true },
      });
      if (maisNova) {
        throw new Error(
          "Já existe uma contagem mais nova aplicada neste lugar. Esta ficou antiga: cancele-a em vez de aprovar.",
        );
      }
      await tx.$queryRaw`SELECT id FROM posicao_estoque WHERE "localId"=${contagem.localId} ORDER BY "insumoId" FOR UPDATE`;
    }

    const insumoIds = contagem.itens.map((i) => i.insumoId);

    const custos = await tx.insumo.findMany({
      where: { id: { in: insumoIds } },
      select: { id: true, custoMedio: true },
    });
    const porInsumo = new Map(custos.map((c) => [c.id, c.custoMedio]));

    const saldos = await saldosNoCorte(
      tx,
      unidade.id,
      contagem.localId,
      insumoIds,
      corte,
    );

    // A quantidade que vale para cada item, já com a decisão de quem confere
    // sobre os não localizados.
    const contadoDe = (item: (typeof contagem.itens)[number]) => {
      if (item.quantidade !== null) return emMilesimos(item.quantidade);
      if (item.marcacao === "NAO_LOCALIZADO" && comoZero.has(item.insumoId)) {
        return 0;
      }
      return null;
    };

    // A REGRA DA CONFERÊNCIA VALE NO SERVIDOR. A tela desabilita o botão
    // enquanto houver item pedindo decisão; aqui a mesma regra recusa a
    // requisição de quem contornou a tela.
    const tolerancia: Tolerancia = {
      bps: contagem.toleranciaBps,
      centavos: contagem.toleranciaCentavos,
    };
    // Insumo > categoria > contagem: as réguas próprias são lidas DENTRO da
    // transação e passam pela mesma função da tela de conferência.
    const proprias = await carregarToleranciasProprias(
      tx,
      contexto.organizacao.id,
    );
    const { resumo } = conferir(
      contagem.itens.map((item) => ({
        insumoId: item.insumoId,
        nome: item.insumo.nome,
        categoria: item.insumo.categoria,
        unidade: item.insumo.unidadeMedida,
        esperadoMilesimos: saldos.get(item.insumoId)?.noCorte ?? null,
        contadoMilesimos: contadoDe(item),
        avariadoMilesimos: item.avariado ? emMilesimos(item.avariado) : 0,
        custoExato: emCustoExato(porInsumo.get(item.insumoId) ?? 0),
        marcacao: item.marcacao,
        recontar: item.recontar,
        justificado: !!item.justificativa?.trim(),
        apresentacoes: [unidadeBase(item.insumo.unidadeMedida)],
      })),
      tolerancia,
      proprias,
    );
    if (resumo.pedemDecisao > 0) {
      throw new Error(
        resumo.pedemDecisao === 1
          ? "Um item está fora da tolerância e ainda não tem justificativa. Justifique, corrija ou peça recontagem antes de aprovar."
          : `${resumo.pedemDecisao} itens estão fora da tolerância e ainda não têm justificativa. Justifique, corrija ou peça recontagem antes de aprovar.`,
      );
    }

    const agora = new Date();

    for (const item of contagem.itens) {
      const custo = porInsumo.get(item.insumoId) ?? 0;
      const saldo = saldos.get(item.insumoId);
      const contado = contadoDe(item);
      const baixadoComoZero = item.quantidade === null && contado === 0;

      await tx.contagemItem.update({
        where: { id: item.id },
        data: {
          custoUnitario: custo,
          saldoEsperado: saldo ? emQuantidade(saldo.noCorte) : null,
          ...(baixadoComoZero
            ? {
                quantidade: 0,
                justificativa:
                  item.justificativa?.trim() ||
                  "Não localizado na contagem; baixado como zero na conferência.",
                corrigidoPorId: contexto.usuario.id,
                corrigidoEm: agora,
              }
            : {}),
        },
      });

      // Em branco é "não contei", não "acabou": o item fica de fora do ajuste,
      // exatamente como fica de fora do CMV.
      if (!ajustaPosicao || contado === null || !saldo) continue;

      const avariado = item.avariado ? emMilesimos(item.avariado) : 0;
      // O avariado ESTAVA na prateleira no corte: conta para achar a
      // diferença, e sai em seguida como perda — não como sumiço.
      const diferenca = contado + avariado - saldo.noCorte;

      if (diferenca !== 0) {
        const tamanho = formatarQuantidade(emQuantidade(Math.abs(diferenca)));
        await tx.movimentoEstoque.create({
          data: {
            unidadeId: unidade.id,
            insumoId: item.insumoId,
            localId: contagem.localId!,
            tipo: "AJUSTE",
            // A quantidade é sempre positiva; o sinal do ajuste vive no motivo
            // e na comparação, não num número negativo escondido no banco.
            quantidade: emQuantidade(Math.abs(diferenca)),
            custoUnitario: custo,
            motivo:
              diferenca < 0
                ? `Faltou ${tamanho} em relação ao sistema`
                : `Sobrou ${tamanho} em relação ao sistema`,
            contagemId: id,
            ocorridoEm: corte,
            registradoPorId: contexto.usuario.id,
          },
        });
      }

      if (avariado > 0) {
        await tx.movimentoEstoque.create({
          data: {
            unidadeId: unidade.id,
            insumoId: item.insumoId,
            localId: contagem.localId!,
            tipo: "PERDA",
            quantidade: emQuantidade(avariado),
            custoUnitario: custo,
            motivo: "Avariado encontrado na contagem",
            contagemId: id,
            ocorridoEm: corte,
            registradoPorId: contexto.usuario.id,
          },
        });
      }

      // SÓ A DIFERENÇA. O saldo de agora já carrega o que entrou e saiu
      // depois do corte; somar a diferença preserva esses movimentos. Sem
      // movimento posterior, a conta dá exatamente o número contado.
      const novoSaldo = saldo.agora + diferenca - avariado;

      await tx.posicaoEstoque.upsert({
        where: {
          localId_insumoId: {
            localId: contagem.localId!,
            insumoId: item.insumoId,
          },
        },
        update: { quantidade: emQuantidade(novoSaldo) },
        create: {
          unidadeId: unidade.id,
          localId: contagem.localId!,
          insumoId: item.insumoId,
          quantidade: emQuantidade(novoSaldo),
        },
      });
    }

    await tx.contagem.update({
      where: { id },
      data: {
        status: "FECHADA",
        fechadaEm: agora,
        fechadaPorId: contexto.usuario.id,
        corteEm: corte,
      },
    });

    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "Contagem",
        entidadeId: id,
        acao: "ALTEROU",
        valoresAntes: { status: contagem.status },
        valoresDepois: {
          status: "FECHADA",
          corte: corte.toISOString(),
          aprovadaPorQuemContou: contouEAprova,
          motivoDaPropriaContagem,
          naoLocalizadosComoZero: [...comoZero],
        },
      },
    });
  });
}

/**
 * Cancela a contagem.
 *
 * Não existe reabrir: uma contagem fechada já pode ter servido de base para um
 * CMV que alguém leu e usou para decidir. Cancelar é explícito — o registro
 * continua no banco, sai das telas e deixa rastro na auditoria.
 *
 * Quem conta cancela a que ainda está com ele. Depois de enviada ou aprovada,
 * a contagem já é de quem confere, e só ele a descarta.
 */
export async function cancelarContagem(contexto: ContextoSessao, id: string) {
  if (
    !pode(contexto, "estoque.contar") &&
    !pode(contexto, "estoque.conferir")
  ) {
    throw new SemPermissao("cancelar contagens");
  }
  const unidade = exigirUnidade(contexto);

  return transacaoSerializavel(async (tx) => {
    await conferirUnidade(tx, contexto, unidade.id);
    await tx.$queryRaw`SELECT id FROM contagem WHERE id=${id} AND "unidadeId"=${unidade.id} FOR UPDATE`;
    const contagem = await tx.contagem.findFirst({
      where: { id, unidadeId: unidade.id },
      select: { status: true },
    });
    if (!contagem) throw new Error("Contagem não encontrada.");
    if (contagem.status === "CANCELADA") return;
    if (contagem.status !== "ABERTA" && !pode(contexto, "estoque.conferir")) {
      throw new SemPermissao(
        "cancelar uma contagem que já foi enviada para conferência",
      );
    }
    await tx.contagem.update({
      where: { id },
      data: { status: "CANCELADA", canceladaEm: new Date() },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "Contagem",
        entidadeId: id,
        acao: "EXCLUIU",
        valoresAntes: { status: contagem.status },
      },
    });
  });
}

async function registrarAuditoria(
  contexto: ContextoSessao,
  acao: "CRIOU" | "ALTEROU" | "EXCLUIU",
  entidadeId: string,
  antes: unknown,
  depois: unknown,
) {
  await db.auditoria.create({
    data: {
      organizacaoId: contexto.organizacao.id,
      unidadeId: contexto.unidadeAtiva?.id ?? null,
      usuarioId: contexto.usuario.id,
      entidade: "Contagem",
      entidadeId,
      acao,
      valoresAntes:
        antes === null ? undefined : JSON.parse(JSON.stringify(antes)),
      valoresDepois:
        depois === null ? undefined : JSON.parse(JSON.stringify(depois)),
    },
  });
}
