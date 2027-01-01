import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { emMilesimos, emQuantidade } from "@/lib/exato";
import { SemPermissao } from "@/lib/erros";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import {
  converterParcelas,
  unidadeBase,
  type Apresentacao,
  type Parcela,
} from "../schemas/conversao";

import { conferirUnidade, exigirUnidade } from "./contagens";
import { saldosNoCorte } from "./saldo-no-corte";

/**
 * A FOLHA — o lado de quem conta.
 *
 * Tudo aqui foi pensado para uma pessoa em pé dentro de uma câmara fria, com
 * uma mão ocupada e o sinal do celular indo e voltando:
 *
 *   UM ITEM POR VEZ. Cada quantidade é gravada sozinha, na hora. Não existe
 *   "salvar a folha": a contagem interrompida no item 23 continua no item 24,
 *   amanhã, em outro aparelho.
 *
 *   A MESMA ESCRITA DUAS VEZES É UMA ESCRITA SÓ. Rede ruim faz o aparelho
 *   repetir o envio sem saber se o primeiro chegou. Cada escrita carrega uma
 *   chave gerada no aparelho; o servidor reconhece a repetida e devolve o que
 *   já gravou, em vez de gravar de novo.
 *
 *   NINGUÉM APAGA A CONTAGEM DE NINGUÉM. Duas pessoas no mesmo item: a
 *   segunda recebe de volta o número da primeira, com nome e hora, e escolhe.
 *   O servidor nunca decide por ela.
 *
 *   QUEM CONTA NÃO VÊ DINHEIRO. Esta camada não devolve custo em hipótese
 *   nenhuma, e só devolve o saldo do sistema quando a contagem não é cega. Não
 *   é a tela que esconde: o dado não sai daqui.
 */

export type MarcacaoDeItem = "NAO_LOCALIZADO" | "A_CONFIRMAR" | null;

/** Um item como o aparelho de quem conta o vê. Sem custo, nunca. */
export type ItemDaFolha = {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  /** Sempre começa pela unidade base, solta. */
  apresentacoes: Apresentacao[];

  /** `null` = ninguém contou. Zero é "acabou". */
  milesimos: number | null;
  marcacao: MarcacaoDeItem;
  avariadoMilesimos: number | null;
  observacao: string | null;
  /** Como o número foi contado — a memória da conversão. */
  parcelas: {
    apresentacaoId: string | null;
    rotulo: string;
    milesimos: number;
  }[];

  contadoPor: string | null;
  /** ISO. Texto, e não `Date`, porque atravessa a fronteira da ação. */
  contadoEm: string | null;

  /** O gerente pediu para contar de novo. */
  recontar: boolean;
  motivoRecontagem: string | null;
  /** Na recontagem, só os itens pedidos voltam a aceitar digitação. */
  travado: boolean;

  /** Só em contagem NÃO cega: o saldo do sistema agora. */
  saldoDoSistemaMilesimos: number | null;
};

export type Folha = {
  id: string;
  titulo: string;
  status: "ABERTA" | "ENVIADA" | "RECONTAGEM" | "FECHADA" | "CANCELADA";
  local: string | null;
  cega: boolean;
  referencia: string;
  prazo: string | null;
  responsavel: string | null;
  itens: ItemDaFolha[];
};

const nomesDe = async (ids: (string | null)[]) => {
  const unicos = [...new Set(ids.filter((id): id is string => !!id))];
  if (unicos.length === 0) return new Map<string, string>();
  const pessoas = await db.usuario.findMany({
    where: { id: { in: unicos } },
    select: { id: true, nome: true },
  });
  return new Map(pessoas.map((p) => [p.id, p.nome]));
};

const incluirItem = {
  insumo: {
    select: {
      id: true,
      nome: true,
      categoria: true,
      unidadeMedida: true,
      embalagens: {
        where: { ativo: true, usoNaContagem: true },
        orderBy: [{ ordem: "asc" as const }, { nome: "asc" as const }],
        select: { id: true, nome: true, fator: true },
      },
    },
  },
  lancamentos: {
    orderBy: { ordem: "asc" as const },
    select: { embalagemId: true, rotulo: true, quantidade: true },
  },
};

type ItemDoBanco = Awaited<
  ReturnType<
    typeof db.contagemItem.findFirstOrThrow<{ include: typeof incluirItem }>
  >
>;

function apresentacoesDe(insumo: ItemDoBanco["insumo"]): Apresentacao[] {
  return [
    unidadeBase(insumo.unidadeMedida),
    ...insumo.embalagens.map((e) => ({
      id: e.id,
      rotulo: e.nome,
      fator: e.fator.toString(),
    })),
  ];
}

function paraFolha(
  item: ItemDoBanco,
  status: Folha["status"],
  nomes: Map<string, string>,
  saldoDoSistema: number | null,
): ItemDaFolha {
  return {
    insumoId: item.insumoId,
    nome: item.insumo.nome,
    categoria: item.insumo.categoria,
    unidade: item.insumo.unidadeMedida,
    apresentacoes: apresentacoesDe(item.insumo),
    milesimos: item.quantidade === null ? null : emMilesimos(item.quantidade),
    marcacao: item.marcacao,
    avariadoMilesimos:
      item.avariado === null ? null : emMilesimos(item.avariado),
    observacao: item.observacao,
    parcelas: item.lancamentos.map((l) => ({
      apresentacaoId: l.embalagemId,
      rotulo: l.rotulo,
      milesimos: emMilesimos(l.quantidade),
    })),
    contadoPor: item.contadoPorId
      ? (nomes.get(item.contadoPorId) ?? null)
      : null,
    contadoEm: item.contadoEm ? item.contadoEm.toISOString() : null,
    recontar: item.recontar,
    motivoRecontagem: item.motivoRecontagem,
    travado: status !== "ABERTA" && !(status === "RECONTAGEM" && item.recontar),
    saldoDoSistemaMilesimos: saldoDoSistema,
  };
}

/**
 * A folha de uma contagem, na ordem em que a pessoa anda pela prateleira.
 *
 * A ordem vem de `ordemNaContagem` do lugar contado; o que ninguém ordenou
 * cai para o fim, por categoria e nome — a folha de sempre.
 */
export async function obterFolha(
  contexto: ContextoSessao,
  id: string,
): Promise<Folha | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const contagem = await db.contagem.findFirst({
    where: { id, unidadeId: unidade.id },
    include: {
      local: { select: { id: true, nome: true } },
      itens: { include: incluirItem },
    },
  });
  if (!contagem) return null;

  const ordens = contagem.localId
    ? await db.posicaoEstoque.findMany({
        where: {
          localId: contagem.localId,
          insumoId: { in: contagem.itens.map((i) => i.insumoId) },
          ordemNaContagem: { not: null },
        },
        select: { insumoId: true, ordemNaContagem: true },
      })
    : [];
  const ordemDe = new Map(ordens.map((o) => [o.insumoId, o.ordemNaContagem!]));

  // O saldo só viaja quando a contagem NÃO é cega. Numa contagem cega ele
  // nem é consultado: o que não foi lido não vaza.
  const saldos = contagem.cega
    ? null
    : await db.$transaction((tx) =>
        saldosNoCorte(
          tx,
          unidade.id,
          contagem.localId,
          contagem.itens.map((i) => i.insumoId),
          new Date(),
        ),
      );

  const nomes = await nomesDe([
    ...contagem.itens.map((i) => i.contadoPorId),
    contagem.responsavelId,
  ]);

  const itens = [...contagem.itens].sort((a, b) => {
    const oa = ordemDe.get(a.insumoId);
    const ob = ordemDe.get(b.insumoId);
    if (oa !== undefined || ob !== undefined) {
      if (oa === undefined) return 1;
      if (ob === undefined) return -1;
      if (oa !== ob) return oa - ob;
    }
    const ca = a.insumo.categoria ?? "\uffff";
    const cb = b.insumo.categoria ?? "\uffff";
    if (ca !== cb) return ca.localeCompare(cb, "pt-BR");
    return a.insumo.nome.localeCompare(b.insumo.nome, "pt-BR");
  });

  return {
    id: contagem.id,
    titulo:
      contagem.descricao ||
      (contagem.local
        ? `Contagem · ${contagem.local.nome}`
        : "Contagem da loja"),
    status: contagem.status,
    local: contagem.local?.nome ?? null,
    cega: contagem.cega,
    referencia: contagem.referencia.toISOString(),
    prazo: contagem.prazoEm ? contagem.prazoEm.toISOString() : null,
    responsavel: contagem.responsavelId
      ? (nomes.get(contagem.responsavelId) ?? null)
      : null,
    itens: itens.map((i) =>
      paraFolha(
        i,
        contagem.status,
        nomes,
        saldos ? (saldos.get(i.insumoId)?.agora ?? null) : null,
      ),
    ),
  };
}

// ---------------------------------------------------------------------------
// GRAVAR UM ITEM
// ---------------------------------------------------------------------------

/** O que o aparelho manda quando a pessoa termina um item. */
export type EscritaDoItem = {
  insumoId: string;
  /** Gerada no aparelho, uma por escrita. Repetida, não grava de novo. */
  chave: string;
  /**
   * O que o aparelho VIA gravado antes de a pessoa mexer. É o que permite
   * saber se alguém gravou outra coisa nesse meio tempo.
   */
  base: { milesimos: number | null; marcacao: MarcacaoDeItem };
  /**
   *   CONTAR          as parcelas somadas viram a quantidade (vazio = zero)
   *   NAO_LOCALIZADO  procurei e não achei: fica sem quantidade, com a marca
   *   LIMPAR          desfaz: volta a "não contado"
   */
  acao: "CONTAR" | "NAO_LOCALIZADO" | "LIMPAR";
  parcelas: Parcela[];
  /** Contei, mas quero que confiram. */
  aConfirmar: boolean;
  avariadoMilesimos: number | null;
  observacao: string | null;
  /** Depois de um conflito, a pessoa escolheu manter o número dela. */
  forcar: boolean;
};

export type ResultadoDaEscrita =
  | { situacao: "GRAVADO" | "REPETIDO"; item: ItemDaFolha }
  | {
      situacao: "CONFLITO";
      /** O que está gravado agora — por outra pessoa. */
      item: ItemDaFolha;
    }
  | { situacao: "RECUSADO"; motivo: string };

const LIMITE_DA_OBSERVACAO = 280;

function mesmoEstado(
  a: { milesimos: number | null; marcacao: MarcacaoDeItem },
  b: { milesimos: number | null; marcacao: MarcacaoDeItem },
) {
  // Em branco não é zero: `null` só é igual a `null`.
  return a.milesimos === b.milesimos && a.marcacao === b.marcacao;
}

/**
 * Grava a contagem de UM item.
 *
 * O total nunca é o que veio do aparelho: as parcelas são convertidas aqui,
 * contra as embalagens cadastradas AGORA, e o fator usado fica congelado em
 * cada linha da memória.
 */
export async function registrarItem(
  contexto: ContextoSessao,
  contagemId: string,
  escrita: EscritaDoItem,
): Promise<ResultadoDaEscrita> {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("preencher contagens");
  }
  const unidade = exigirUnidade(contexto);

  if (!escrita.chave || escrita.chave.length > 80) {
    return { situacao: "RECUSADO", motivo: "Escrita sem identificação." };
  }
  const observacao = escrita.observacao?.trim() || null;
  if (observacao && observacao.length > LIMITE_DA_OBSERVACAO) {
    return {
      situacao: "RECUSADO",
      motivo: `A observação passa de ${LIMITE_DA_OBSERVACAO} letras.`,
    };
  }
  const avariado = escrita.avariadoMilesimos;
  if (avariado !== null && (!Number.isInteger(avariado) || avariado < 0)) {
    return { situacao: "RECUSADO", motivo: "Quantidade avariada inválida." };
  }

  const resultado = await transacaoSerializavel(async (tx) => {
    await conferirUnidade(tx, contexto, unidade.id);
    // A trava é na contagem: gravar um item e enviar a folha não podem
    // acontecer ao mesmo tempo sem que um veja o outro.
    await tx.$queryRaw`SELECT id FROM contagem WHERE id=${contagemId} AND "unidadeId"=${unidade.id} FOR UPDATE`;

    const contagem = await tx.contagem.findFirst({
      where: { id: contagemId, unidadeId: unidade.id },
      select: { status: true },
    });
    if (!contagem) {
      return { tipo: "recusado", motivo: "Contagem não encontrada." } as const;
    }

    const item = await tx.contagemItem.findFirst({
      where: { contagemId, insumoId: escrita.insumoId },
      include: incluirItem,
    });
    if (!item) {
      return {
        tipo: "recusado",
        motivo: "Este insumo não faz parte desta contagem.",
      } as const;
    }

    // A MESMA ESCRITA DE NOVO: o primeiro envio chegou, e o aparelho não
    // soube. Devolve o que está gravado, sem tocar em nada — nem no status,
    // que pode até já ter mudado.
    if (item.chaveDaEscrita === escrita.chave) {
      return { tipo: "repetido", item, status: contagem.status } as const;
    }

    if (contagem.status === "RECONTAGEM" && !item.recontar) {
      return {
        tipo: "recusado",
        motivo:
          "Este item não está na recontagem. Só os itens pedidos pelo gerente aceitam alteração.",
      } as const;
    }
    if (contagem.status !== "ABERTA" && contagem.status !== "RECONTAGEM") {
      return {
        tipo: "recusado",
        motivo:
          contagem.status === "ENVIADA"
            ? "Esta contagem já foi enviada para conferência e não aceita alterações."
            : "Esta contagem já foi encerrada e não aceita alterações.",
      } as const;
    }

    // ---- O que a pessoa quer gravar ----
    let novo: { milesimos: number | null; marcacao: MarcacaoDeItem };
    let parcelas: {
      embalagemId: string | null;
      rotulo: string;
      fatorExato: number;
      milesimos: number;
    }[] = [];

    if (escrita.acao === "LIMPAR") {
      novo = { milesimos: null, marcacao: null };
    } else if (escrita.acao === "NAO_LOCALIZADO") {
      novo = { milesimos: null, marcacao: "NAO_LOCALIZADO" };
    } else {
      const conversao = converterParcelas(
        escrita.parcelas,
        apresentacoesDe(item.insumo),
      );
      if (!conversao.ok) {
        return { tipo: "recusado", motivo: conversao.erro } as const;
      }
      novo = {
        milesimos: conversao.totalMilesimos,
        marcacao: escrita.aConfirmar ? "A_CONFIRMAR" : null,
      };
      parcelas = conversao.parcelas.map((p) => ({
        embalagemId: p.apresentacaoId,
        rotulo: p.rotulo,
        fatorExato: p.fatorExato,
        milesimos: p.milesimos,
      }));
    }

    // ---- Alguém gravou outra coisa enquanto esta pessoa contava? ----
    const noBanco = {
      milesimos: item.quantidade === null ? null : emMilesimos(item.quantidade),
      marcacao: item.marcacao,
    };
    if (
      !escrita.forcar &&
      !mesmoEstado(noBanco, escrita.base) &&
      // Duas pessoas chegaram ao MESMO número: não há o que resolver.
      !mesmoEstado(noBanco, novo)
    ) {
      return { tipo: "conflito", item, status: contagem.status } as const;
    }

    const agora = new Date();
    const limpou = escrita.acao === "LIMPAR";

    await tx.contagemLancamento.deleteMany({ where: { itemId: item.id } });
    const gravado = await tx.contagemItem.update({
      where: { id: item.id },
      data: {
        quantidade:
          novo.milesimos === null ? null : emQuantidade(novo.milesimos),
        marcacao: novo.marcacao,
        avariado:
          limpou || avariado === null || avariado === 0
            ? null
            : emQuantidade(avariado),
        observacao: limpou ? null : observacao,
        contadoPorId: limpou ? null : contexto.usuario.id,
        contadoEm: limpou ? null : agora,
        chaveDaEscrita: escrita.chave,
        // Na recontagem, a primeira resposta é guardada antes de ser trocada:
        // é ela que prova que houve um erro, e de quanto.
        ...(contagem.status === "RECONTAGEM" &&
        item.quantidadeOriginal === null &&
        item.quantidade !== null
          ? { quantidadeOriginal: item.quantidade }
          : {}),
        lancamentos: {
          create: parcelas.map((p, ordem) => ({
            embalagemId: p.embalagemId,
            rotulo: p.rotulo,
            fator: p.fatorExato / 10_000,
            quantidade: emQuantidade(p.milesimos),
            ordem,
          })),
        },
      },
      include: incluirItem,
    });

    return { tipo: "gravado", item: gravado, status: contagem.status } as const;
  });

  if (resultado.tipo === "recusado") {
    return { situacao: "RECUSADO", motivo: resultado.motivo };
  }

  const nomes = await nomesDe([resultado.item.contadoPorId]);
  const item = paraFolha(resultado.item, resultado.status, nomes, null);

  if (resultado.tipo === "conflito") return { situacao: "CONFLITO", item };
  return {
    situacao: resultado.tipo === "gravado" ? "GRAVADO" : "REPETIDO",
    item,
  };
}

// ---------------------------------------------------------------------------
// ENVIAR PARA CONFERÊNCIA
// ---------------------------------------------------------------------------

export type ResumoDoEnvio = {
  contados: number;
  zerados: number;
  naoLocalizados: number;
  aConfirmar: number;
  naoContados: number;
};

/**
 * Envia a contagem para conferência.
 *
 * Não mexe em saldo nenhum: enviar é dizer "terminei". O que o envio faz é
 * TRAVAR a folha para quem contou e TIRAR A FOTOGRAFIA do saldo do sistema no
 * instante do corte — é contra ela que o gerente vai ver a divergência.
 *
 * Enviar duas vezes é enviar uma: a segunda requisição encontra a contagem já
 * enviada e devolve o mesmo resumo.
 *
 * Item não contado NÃO vira zero. Ele segue em branco, aparece no topo da
 * conferência, e fica de fora do ajuste e do CMV.
 */
export async function enviarContagem(
  contexto: ContextoSessao,
  id: string,
): Promise<ResumoDoEnvio> {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("enviar contagens");
  }
  const unidade = exigirUnidade(contexto);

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
            marcacao: true,
            recontar: true,
            contadoEm: true,
          },
        },
      },
    });
    if (!contagem) throw new Error("Contagem não encontrada.");

    const resumo: ResumoDoEnvio = {
      contados: contagem.itens.filter((i) => i.quantidade !== null).length,
      zerados: contagem.itens.filter(
        (i) => i.quantidade !== null && Number(i.quantidade) === 0,
      ).length,
      naoLocalizados: contagem.itens.filter(
        (i) => i.marcacao === "NAO_LOCALIZADO",
      ).length,
      aConfirmar: contagem.itens.filter((i) => i.marcacao === "A_CONFIRMAR")
        .length,
      naoContados: contagem.itens.filter(
        (i) => i.quantidade === null && i.marcacao !== "NAO_LOCALIZADO",
      ).length,
    };

    // Já enviada (ou já aprovada): o segundo toque no botão não faz nada.
    if (contagem.status === "ENVIADA" || contagem.status === "FECHADA") {
      return resumo;
    }
    if (contagem.status === "CANCELADA") {
      throw new Error("Esta contagem foi cancelada.");
    }

    if (resumo.contados + resumo.naoLocalizados === 0) {
      throw new Error(
        "Nada foi contado ainda. Conte ao menos um item antes de enviar.",
      );
    }

    if (contagem.status === "RECONTAGEM") {
      const pendentes = contagem.itens.filter(
        (i) =>
          i.recontar &&
          (!i.contadoEm ||
            !contagem.recontagemPedidaEm ||
            i.contadoEm <= contagem.recontagemPedidaEm),
      ).length;
      if (pendentes > 0) {
        throw new Error(
          pendentes === 1
            ? "Falta recontar um item pedido pelo gerente."
            : `Faltam recontar ${pendentes} itens pedidos pelo gerente.`,
        );
      }
    }

    // O corte é o instante que a contagem representa. Numa recontagem ele
    // não anda: o gerente comparou os números contra aquele instante, e
    // mudá-lo agora mudaria o esperado debaixo da conferência.
    const corte = contagem.corteEm ?? contagem.referencia;
    const saldos = await saldosNoCorte(
      tx,
      unidade.id,
      contagem.localId,
      contagem.itens.map((i) => i.insumoId),
      corte,
    );
    for (const item of contagem.itens) {
      const saldo = saldos.get(item.insumoId);
      await tx.contagemItem.update({
        where: { id: item.id },
        data: {
          saldoEsperado: saldo ? emQuantidade(saldo.noCorte) : null,
          recontar: false,
        },
      });
    }

    const agora = new Date();
    await tx.contagem.update({
      where: { id },
      data: {
        status: "ENVIADA",
        corteEm: corte,
        enviadaEm: agora,
        enviadaPorId: contexto.usuario.id,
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
        valoresDepois: { status: "ENVIADA", ...resumo },
      },
    });

    return resumo;
  });
}
