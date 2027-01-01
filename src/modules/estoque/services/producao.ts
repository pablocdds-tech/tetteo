import { Prisma } from "@prisma/client";

import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import {
  emCentavos,
  emCustoExato,
  emMilesimos,
  valorDaQuantidade,
} from "@/lib/exato";
import { db } from "@/server/db";
import { transacaoSerializavel } from "@/server/transacao-serializavel";

import {
  calcularProducao,
  chaveDaSaida,
  CHAVE_DE_LOTE,
  loteDaChave,
  mediaComAEntrada,
  mediaSemAEntrada,
  ordemDaChave,
  prefixoDoLote,
  rendimentoDaProducao,
  type CriterioDeCusto,
  type UnidadeDeMedida,
} from "../schemas/producao";

import { exigirUnidade } from "./contagens";

/**
 * A PRODUÇÃO — a mercadoria que muda de forma.
 *
 * Carne de sol crua entra na panela; carne de sol preparada sai dela. São
 * dois insumos diferentes, e esta camada é a única ponte entre eles. Três
 * coisas acontecem juntas, ou nenhuma acontece:
 *
 *   SALDO   o cru baixa, o preparado sobe, no mesmo lugar.
 *   CUSTO   o que o cru valia passa para o preparado — nem um centavo a mais
 *           (a conta é de `schemas/producao.ts`, a mesma que a tela mostrou).
 *   PERDA   o que queimou ou caiu no meio sai do custo do produto e vira
 *           perda à vista, ligada a esta produção.
 *
 * COMO UMA PRODUÇÃO COM VÁRIAS SAÍDAS É GUARDADA
 *
 * A tabela `Producao` tem um insumo produzido por registro. Coxão mole que
 * vira bife, isca e apara são TRÊS registros, ligados pelo LOTE — o prefixo
 * comum da `chave`:
 *
 *     a tela manda           3f1c…9a
 *     os registros ficam     3f1c…9a#1   3f1c…9a#2   3f1c…9a#3
 *
 * Os consumos e a perda extraordinária apontam para o registro #1 (uma
 * produção consome uma vez só, não uma vez por saída); cada entrada aponta
 * para o registro da sua saída. A perda extraordinária também fica inteira
 * no #1 — somar `custoTotal` e `custoDaPerdaExtraordinaria` dos registros do
 * lote dá os totais da produção, sem contar nada duas vezes.
 *
 * A MESMA REQUISIÇÃO DUAS VEZES
 *
 * `@@unique([unidadeId, chave])` é a trava de verdade. O serviço procura o
 * lote antes de gravar e devolve o que já existe; se duas requisições iguais
 * passarem juntas pela procura, a segunda bate na unicidade, e então relê.
 * Em nenhum dos caminhos o insumo baixa em dobro.
 *
 * ORDEM DAS TRAVAS: insumo → posição, a mesma de `postarNota`. Produção e
 * nota do mesmo insumo ao mesmo tempo entram em fila, não em cruz.
 */

type Tx = Prisma.TransactionClient;

/** O começo do motivo de todo movimento criado por um estorno. */
const MOTIVO_DO_ESTORNO = "Estorno da produção";
const MOTIVO_DA_PERDA = "Perda extraordinária na produção";

export type DadosDaNovaProducao = {
  /** O lote: gerado pela tela, uma vez por formulário aberto. */
  chave: string;
  localId: string;
  ocorridaEm: Date | null;
  descricao: string | null;
  observacao: string | null;
  rendimentoEsperadoBps: number | null;
  criterio: CriterioDeCusto;
  entradas: {
    insumoId: string;
    milesimos: number;
    /** Quanto deste insumo se perdeu fora do normal (parte de `milesimos`). */
    perdaMilesimos: number;
  }[];
  saidas: {
    insumoId: string;
    milesimos: number;
    peso?: number | null;
  }[];
};

export type ProducaoRegistrada = {
  /** O registro #1 do lote — o endereço da produção nas telas. */
  id: string;
  lote: string;
  /** Já existia: nada foi baixado de novo. */
  repetida: boolean;
  /** Insumos consumidos além do saldo que o sistema tinha naquele lugar. */
  alemDoSaldo: string[];
};

export async function registrarProducao(
  contexto: ContextoSessao,
  dados: DadosDaNovaProducao,
): Promise<ProducaoRegistrada> {
  if (!pode(contexto, "estoque.contar")) {
    throw new SemPermissao("registrar produções");
  }
  const unidade = exigirUnidade(contexto);

  if (!CHAVE_DE_LOTE.test(dados.chave)) {
    throw new Error(
      "Produção sem identificação. Recarregue a página e tente de novo.",
    );
  }
  if (
    dados.rendimentoEsperadoBps !== null &&
    (!Number.isInteger(dados.rendimentoEsperadoBps) ||
      dados.rendimentoEsperadoBps <= 0 ||
      dados.rendimentoEsperadoBps > 100_000)
  ) {
    throw new Error("Rendimento esperado inválido.");
  }

  const gravar = () =>
    transacaoSerializavel(async (tx) => {
      const existente = await registrosDoLote(tx, unidade.id, dados.chave);
      if (existente.length > 0) {
        return {
          id: existente[0].id,
          lote: dados.chave,
          repetida: true,
          alemDoSaldo: [],
        };
      }
      return gravarProducao(tx, contexto, unidade.id, dados);
    });

  let resultado: ProducaoRegistrada;
  try {
    resultado = await gravar();
  } catch (erro) {
    // Duas requisições iguais ao mesmo tempo: a outra gravou primeiro.
    if (
      erro instanceof Prisma.PrismaClientKnownRequestError &&
      erro.code === "P2002"
    ) {
      const existente = await registrosDoLote(db, unidade.id, dados.chave);
      if (existente.length === 0) throw erro;
      return {
        id: existente[0].id,
        lote: dados.chave,
        repetida: true,
        alemDoSaldo: [],
      };
    }
    throw erro;
  }

  return resultado;
}

/** Os registros de um lote, na ordem das saídas. */
async function registrosDoLote(
  tx: Tx | typeof db,
  unidadeId: string,
  lote: string,
) {
  const registros = await tx.producao.findMany({
    where: { unidadeId, chave: { startsWith: prefixoDoLote(lote) } },
  });
  return registros
    .filter((r) => loteDaChave(r.chave) === lote)
    .sort((a, b) => ordemDaChave(a.chave) - ordemDaChave(b.chave));
}

/** Trava insumos e posições, na ordem combinada, e devolve o retrato deles. */
async function travar(
  tx: Tx,
  organizacaoId: string,
  insumoIdsSoltos: string[],
) {
  const insumoIds = [...new Set(insumoIdsSoltos)].sort();
  if (insumoIds.length === 0) {
    throw new Error("Produção sem insumos para movimentar.");
  }

  await tx.$queryRaw`
    SELECT "id" FROM "insumo" WHERE "id" IN (${Prisma.join(insumoIds)})
    ORDER BY "id" FOR NO KEY UPDATE`;

  // O custo médio é da ORGANIZAÇÃO, então a média pesa o saldo da rede
  // inteira — e as posições são travadas para esse peso não mudar no meio.
  await tx.$queryRaw`
    SELECT p."id" FROM "posicao_estoque" p
    JOIN "insumo" i ON i."id" = p."insumoId"
    WHERE i."organizacaoId" = ${organizacaoId}
      AND p."insumoId" IN (${Prisma.join(insumoIds)})
    ORDER BY p."insumoId", p."localId" FOR UPDATE OF p`;

  const [insumos, posicoes] = await Promise.all([
    tx.insumo.findMany({
      where: { id: { in: insumoIds }, organizacaoId, excluidoEm: null },
      select: {
        id: true,
        nome: true,
        unidadeMedida: true,
        custoMedio: true,
      },
    }),
    tx.posicaoEstoque.findMany({
      where: { insumoId: { in: insumoIds }, insumo: { organizacaoId } },
      select: { insumoId: true, localId: true, quantidade: true },
    }),
  ]);

  const saldoDaRede = new Map<string, number>();
  const saldoPorLugar = new Map<string, number>();
  for (const p of posicoes) {
    const quantidade = emMilesimos(p.quantidade);
    saldoDaRede.set(
      p.insumoId,
      (saldoDaRede.get(p.insumoId) ?? 0) + quantidade,
    );
    saldoPorLugar.set(`${p.localId}:${p.insumoId}`, quantidade);
  }

  return {
    insumos: new Map(insumos.map((i) => [i.id, i])),
    saldoDaRede,
    saldoNoLugar: (localId: string, insumoId: string) =>
      saldoPorLugar.get(`${localId}:${insumoId}`) ?? 0,
  };
}

const decimal = (inteiro: number, casas: number) =>
  new Prisma.Decimal(inteiro).div(10 ** casas);

/** Soma (ou tira, com sinal negativo) do saldo de um lugar. */
function mexerNaPosicao(
  tx: Tx,
  unidadeId: string,
  localId: string,
  insumoId: string,
  milesimos: number,
) {
  // `upsert` porque a cozinha produz no lugar onde está: o preparado pode
  // nunca ter tido posição ali, e o cru pode ter chegado hoje sem contagem.
  return tx.posicaoEstoque.upsert({
    where: { localId_insumoId: { localId, insumoId } },
    update: { quantidade: { increment: decimal(milesimos, 3) } },
    create: {
      unidadeId,
      localId,
      insumoId,
      quantidade: decimal(milesimos, 3),
    },
  });
}

async function gravarProducao(
  tx: Tx,
  contexto: ContextoSessao,
  unidadeId: string,
  dados: DadosDaNovaProducao,
): Promise<ProducaoRegistrada> {
  const local = await tx.localEstoque.findFirst({
    where: { id: dados.localId, unidadeId, ativo: true },
    select: { id: true },
  });
  if (!local) throw new Error("Lugar não encontrado nesta unidade.");

  const todos = [
    ...dados.entradas.map((e) => e.insumoId),
    ...dados.saidas.map((s) => s.insumoId),
  ];
  if (todos.length === 0) throw new Error("Informe o que entrou e o que saiu.");

  const retrato = await travar(tx, contexto.organizacao.id, todos);
  if (todos.some((id) => !retrato.insumos.has(id))) {
    throw new Error("Insumo não encontrado.");
  }
  const insumo = (id: string) => retrato.insumos.get(id)!;

  // A conta é refeita AQUI, com o custo lido depois da trava. O que a tela
  // mostrou é uma prévia honesta, mas o que vale é o custo deste instante.
  const conta = calcularProducao({
    entradas: dados.entradas.map((e) => ({
      insumoId: e.insumoId,
      unidade: insumo(e.insumoId).unidadeMedida as UnidadeDeMedida,
      milesimos: e.milesimos,
      custoExato: emCustoExato(insumo(e.insumoId).custoMedio),
      perdaMilesimos: e.perdaMilesimos,
    })),
    saidas: dados.saidas.map((s) => ({
      insumoId: s.insumoId,
      unidade: insumo(s.insumoId).unidadeMedida as UnidadeDeMedida,
      milesimos: s.milesimos,
      peso: s.peso ?? null,
    })),
    criterio: dados.criterio,
    rendimentoEsperadoBps: dados.rendimentoEsperadoBps,
  });
  if (!conta.ok) throw new Error(conta.erro);
  const producao = conta.producao;

  const ocorridaEm = dados.ocorridaEm ?? new Date();
  const descricao = dados.descricao?.trim() || null;

  // --- um registro por saída ----------------------------------------------
  const registros: { id: string }[] = [];
  for (const [i, saida] of producao.saidas.entries()) {
    // A perda extraordinária fica inteira no primeiro registro (ver o topo).
    const perda = i === 0 ? producao.custoDaPerdaCentavos : 0;
    registros.push(
      await tx.producao.create({
        data: {
          unidadeId,
          localId: dados.localId,
          insumoProduzidoId: saida.insumoId,
          descricao,
          quantidadeProduzida: decimal(saida.milesimos, 3),
          quantidadeBase:
            producao.baseDeCadaSaida[i] === null
              ? null
              : decimal(producao.baseDeCadaSaida[i]!, 3),
          rendimentoEsperadoBps: dados.rendimentoEsperadoBps,
          custoDosInsumos: decimal(saida.custoCentavos + perda, 2),
          custoDaPerdaExtraordinaria: decimal(perda, 2),
          custoTotal: decimal(saida.custoCentavos, 2),
          custoUnitario: decimal(saida.custoUnitarioExato, 4),
          chave: chaveDaSaida(dados.chave, i + 1),
          ocorridaEm,
          registradaPorId: contexto.usuario.id,
          observacao: dados.observacao?.trim() || null,
        },
        select: { id: true },
      }),
    );
  }
  const principal = registros[0].id;

  // --- o que entrou: consumo e, se houve, perda extraordinária --------------
  const alemDoSaldo: string[] = [];
  for (const entrada of dados.entradas) {
    const custo = insumo(entrada.insumoId).custoMedio;
    const paraOProduto = entrada.milesimos - entrada.perdaMilesimos;

    if (
      retrato.saldoNoLugar(dados.localId, entrada.insumoId) < entrada.milesimos
    ) {
      alemDoSaldo.push(insumo(entrada.insumoId).nome);
    }

    if (paraOProduto > 0) {
      await tx.movimentoEstoque.create({
        data: {
          unidadeId,
          insumoId: entrada.insumoId,
          localId: dados.localId,
          tipo: "PRODUCAO_CONSUMO",
          quantidade: decimal(paraOProduto, 3),
          // Congelado agora: o consumo de hoje vale o custo de hoje.
          custoUnitario: custo,
          motivo: descricao,
          producaoId: principal,
          ocorridoEm: ocorridaEm,
          registradoPorId: contexto.usuario.id,
        },
      });
    }
    if (entrada.perdaMilesimos > 0) {
      await tx.movimentoEstoque.create({
        data: {
          unidadeId,
          insumoId: entrada.insumoId,
          localId: dados.localId,
          tipo: "PERDA",
          quantidade: decimal(entrada.perdaMilesimos, 3),
          custoUnitario: custo,
          motivo:
            `${MOTIVO_DA_PERDA}: ${descricao ?? producao.saidas.map((s) => insumo(s.insumoId).nome).join(", ")}`.slice(
              0,
              200,
            ),
          producaoId: principal,
          ocorridoEm: ocorridaEm,
          registradoPorId: contexto.usuario.id,
        },
      });
    }
    await mexerNaPosicao(
      tx,
      unidadeId,
      dados.localId,
      entrada.insumoId,
      -entrada.milesimos,
    );
  }

  // --- o que saiu: entrada no saldo e no custo médio -----------------------
  for (const [i, saida] of producao.saidas.entries()) {
    await tx.movimentoEstoque.create({
      data: {
        unidadeId,
        insumoId: saida.insumoId,
        localId: dados.localId,
        tipo: "PRODUCAO_ENTRADA",
        quantidade: decimal(saida.milesimos, 3),
        custoUnitario: decimal(saida.custoUnitarioExato, 4),
        motivo: descricao,
        producaoId: registros[i].id,
        ocorridoEm: ocorridaEm,
        registradoPorId: contexto.usuario.id,
      },
    });

    // Saída SEM custo (apara com peso zero, ou insumos que entraram sem custo
    // cadastrado) não mexe na média: custo desconhecido não é custo zero, e
    // diluir a média com ele barateria o preparado que já estava na prateleira.
    if (saida.custoUnitarioExato > 0) {
      await tx.insumo.update({
        where: { id: saida.insumoId },
        data: {
          custoMedio: decimal(
            mediaComAEntrada(
              retrato.saldoDaRede.get(saida.insumoId) ?? 0,
              emCustoExato(insumo(saida.insumoId).custoMedio),
              saida.milesimos,
              saida.custoUnitarioExato,
            ),
            4,
          ),
          custoUltimo: decimal(saida.custoUnitarioExato, 4),
          atualizadoPorId: contexto.usuario.id,
        },
      });
    }

    await mexerNaPosicao(
      tx,
      unidadeId,
      dados.localId,
      saida.insumoId,
      saida.milesimos,
    );
  }

  await tx.auditoria.create({
    data: {
      organizacaoId: contexto.organizacao.id,
      unidadeId,
      usuarioId: contexto.usuario.id,
      entidade: "Producao",
      entidadeId: principal,
      acao: "CRIOU",
      valoresDepois: {
        lote: dados.chave,
        localId: dados.localId,
        descricao,
        entradas: dados.entradas,
        saidas: producao.saidas.map((s) => ({
          insumoId: s.insumoId,
          milesimos: s.milesimos,
          custoCentavos: s.custoCentavos,
        })),
        custoDosInsumosCentavos: producao.custoDosInsumosCentavos,
        custoDaPerdaCentavos: producao.custoDaPerdaCentavos,
        rendimentoBps: producao.rendimentoBps,
      },
    },
  });

  return { id: principal, lote: dados.chave, repetida: false, alemDoSaldo };
}

// ---------------------------------------------------------------------------
// ESTORNO
// ---------------------------------------------------------------------------

/**
 * Desfaz uma produção registrada por engano.
 *
 * NADA É APAGADO. Cada movimento ganha o seu inverso, com a mesma quantidade
 * e o mesmo custo congelado:
 *
 *   usado em produção      → entrada por produção (o cru volta)
 *   entrada por produção   → usado em produção (o preparado sai)
 *   perda extraordinária   → a mesma perda com quantidade NEGATIVA
 *
 * A perda negativa é o estorno clássico de razão: qualquer relatório que some
 * as perdas do período chega a zero sem precisar saber que houve estorno.
 *
 * O custo médio também volta: o que retorna entra na média como uma entrada
 * comum; o que sai é retirado dela pela conta inversa, quando ainda há saldo
 * para carregar uma média.
 *
 * Exige `estoque.conferir` — desfazer uma produção mexe no custo de dois
 * insumos, e é o tipo de correção que pede um segundo par de olhos.
 * Repetido, não faz nada: a produção já está estornada.
 */
export async function estornarProducao(
  contexto: ContextoSessao,
  id: string,
  motivo: string,
): Promise<{ repetida: boolean }> {
  if (!pode(contexto, "estoque.conferir")) {
    throw new SemPermissao("estornar produções");
  }
  const unidade = exigirUnidade(contexto);
  const porQue = motivo.trim();
  if (porQue.length < 3) {
    throw new Error("Diga por que a produção está sendo estornada.");
  }

  return transacaoSerializavel(async (tx) => {
    const alvo = await tx.producao.findFirst({
      where: { id, unidadeId: unidade.id },
      select: { chave: true },
    });
    if (!alvo) throw new Error("Produção não encontrada nesta unidade.");
    const lote = loteDaChave(alvo.chave);

    // Os registros primeiro: dois estornos ao mesmo tempo entram em fila, e o
    // segundo encontra a produção já estornada.
    const ids = (await registrosDoLote(tx, unidade.id, lote)).map((r) => r.id);
    await tx.$queryRaw`
      SELECT "id" FROM "producao" WHERE "id" IN (${Prisma.join(ids)})
      ORDER BY "id" FOR NO KEY UPDATE`;
    const registros = await tx.producao.findMany({
      where: { id: { in: ids } },
      select: { id: true, status: true },
    });
    if (registros.every((r) => r.status === "ESTORNADA")) {
      return { repetida: true };
    }

    const movimentos = await tx.movimentoEstoque.findMany({
      where: { producaoId: { in: ids }, unidadeId: unidade.id },
      orderBy: { criadoEm: "asc" },
    });
    const retrato = await travar(
      tx,
      contexto.organizacao.id,
      movimentos.map((m) => m.insumoId),
    );

    const agora = new Date();
    const motivoDoMovimento = `${MOTIVO_DO_ESTORNO}: ${porQue}`.slice(0, 200);
    // O saldo da rede anda junto com os movimentos inversos, para a média de
    // um insumo que aparece em duas linhas pesar o saldo certo em cada uma.
    const saldo = new Map(retrato.saldoDaRede);
    const medio = new Map(
      [...retrato.insumos.values()].map((i) => [
        i.id,
        emCustoExato(i.custoMedio),
      ]),
    );

    for (const m of movimentos) {
      const quantidade = emMilesimos(m.quantidade);
      const custo = emCustoExato(m.custoUnitario);
      const saldoAtual = saldo.get(m.insumoId) ?? 0;
      const medioAtual = medio.get(m.insumoId) ?? 0;
      const base = {
        unidadeId: unidade.id,
        insumoId: m.insumoId,
        localId: m.localId,
        custoUnitario: m.custoUnitario,
        motivo: motivoDoMovimento,
        producaoId: m.producaoId,
        ocorridoEm: agora,
        registradoPorId: contexto.usuario.id,
      };

      if (m.tipo === "PRODUCAO_ENTRADA") {
        // O produzido sai, e leva o custo com que entrou.
        await tx.movimentoEstoque.create({
          data: { ...base, tipo: "PRODUCAO_CONSUMO", quantidade: m.quantidade },
        });
        await mexerNaPosicao(
          tx,
          unidade.id,
          m.localId,
          m.insumoId,
          -quantidade,
        );
        if (custo > 0) {
          const novo = mediaSemAEntrada(
            saldoAtual,
            medioAtual,
            quantidade,
            custo,
          );
          if (novo !== null) medio.set(m.insumoId, novo);
        }
        saldo.set(m.insumoId, saldoAtual - quantidade);
        continue;
      }

      // Consumo ou perda extraordinária: o insumo volta para a prateleira.
      await tx.movimentoEstoque.create({
        data:
          m.tipo === "PERDA"
            ? {
                ...base,
                tipo: "PERDA",
                quantidade: m.quantidade.negated(),
                // Mesmo começo do motivo da perda original: no resumo de
                // perdas as duas caem no mesmo grupo e se anulam.
                motivo: `${MOTIVO_DA_PERDA}: estornada — ${porQue}`.slice(
                  0,
                  200,
                ),
              }
            : { ...base, tipo: "PRODUCAO_ENTRADA", quantidade: m.quantidade },
      });
      await mexerNaPosicao(tx, unidade.id, m.localId, m.insumoId, quantidade);
      if (custo > 0) {
        medio.set(
          m.insumoId,
          mediaComAEntrada(saldoAtual, medioAtual, quantidade, custo),
        );
      }
      saldo.set(m.insumoId, saldoAtual + quantidade);
    }

    for (const [insumoId, novo] of medio) {
      if (novo === emCustoExato(retrato.insumos.get(insumoId)!.custoMedio)) {
        continue;
      }
      await tx.insumo.update({
        where: { id: insumoId },
        data: {
          custoMedio: decimal(novo, 4),
          atualizadoPorId: contexto.usuario.id,
        },
      });
    }

    await tx.producao.updateMany({
      where: { id: { in: ids } },
      data: {
        status: "ESTORNADA",
        estornadaEm: agora,
        estornadaPorId: contexto.usuario.id,
        motivoEstorno: porQue.slice(0, 400),
      },
    });

    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "Producao",
        entidadeId: ids[0],
        acao: "ALTEROU",
        valoresAntes: { status: "REGISTRADA" },
        valoresDepois: { status: "ESTORNADA", motivo: porQue, lote },
      },
    });

    return { repetida: false };
  });
}

// ---------------------------------------------------------------------------
// LEITURA
// ---------------------------------------------------------------------------

export type LinhaDaProducao = {
  insumoId: string;
  nome: string;
  unidade: UnidadeDeMedida;
  rotulo: string;
  milesimos: number;
};

export type ProducaoNaLista = {
  id: string;
  lote: string;
  ocorridaEm: Date;
  descricao: string | null;
  observacao: string | null;
  local: string;
  status: "REGISTRADA" | "ESTORNADA";
  estornadaEm: Date | null;
  motivoEstorno: string | null;
  registradaPor: string | null;
  entradas: (LinhaDaProducao & {
    perdaMilesimos: number;
    custoCentavos: number | null;
  })[];
  saidas: (LinhaDaProducao & {
    custoCentavos: number | null;
    custoUnitarioExato: number | null;
  })[];
  rendimentoBps: number | null;
  rendimentoEsperadoBps: number | null;
  desvioBps: number | null;
  /** `null` para quem não pode ver custos — o servidor é quem esconde. */
  custoDosInsumosCentavos: number | null;
  custoDaPerdaCentavos: number | null;
  custoTotalCentavos: number | null;
};

const incluirNaLeitura = {
  local: { select: { nome: true } },
  movimentos: {
    orderBy: { criadoEm: "asc" },
    include: {
      insumo: {
        select: { nome: true, unidadeMedida: true, unidadeRotulo: true },
      },
    },
  },
} satisfies Prisma.ProducaoInclude;

type RegistroLido = Prisma.ProducaoGetPayload<{
  include: typeof incluirNaLeitura;
}>;

/** Junta os registros de um lote numa produção só, como a tela a mostra. */
function montar(
  registros: RegistroLido[],
  verCustos: boolean,
  nomes: Map<string, string>,
): ProducaoNaLista {
  const ordenados = [...registros].sort(
    (a, b) => ordemDaChave(a.chave) - ordemDaChave(b.chave),
  );
  const principal = ordenados[0];

  // Os movimentos do estorno carregam o mesmo `producaoId`; a produção é
  // descrita só pelos ORIGINAIS.
  const originais = ordenados
    .flatMap((r) => r.movimentos)
    .filter(
      (m) =>
        !m.motivo?.startsWith(MOTIVO_DO_ESTORNO) && !m.quantidade.isNegative(),
    );

  const entradas = new Map<string, ProducaoNaLista["entradas"][number]>();
  for (const m of originais) {
    if (m.tipo !== "PRODUCAO_CONSUMO" && m.tipo !== "PERDA") continue;
    const quantidade = emMilesimos(m.quantidade);
    const valor = valorDaQuantidade(quantidade, emCustoExato(m.custoUnitario));
    const linha = entradas.get(m.insumoId) ?? {
      insumoId: m.insumoId,
      nome: m.insumo.nome,
      unidade: m.insumo.unidadeMedida as UnidadeDeMedida,
      rotulo: m.insumo.unidadeRotulo ?? m.insumo.unidadeMedida,
      milesimos: 0,
      perdaMilesimos: 0,
      custoCentavos: verCustos ? 0 : null,
    };
    linha.milesimos += quantidade;
    if (m.tipo === "PERDA") linha.perdaMilesimos += quantidade;
    if (linha.custoCentavos !== null) linha.custoCentavos += valor;
    entradas.set(m.insumoId, linha);
  }

  const saidas = ordenados.map((r) => {
    const movimento = originais.find(
      (m) => m.tipo === "PRODUCAO_ENTRADA" && m.producaoId === r.id,
    );
    return {
      insumoId: r.insumoProduzidoId,
      nome: movimento?.insumo.nome ?? "Insumo removido",
      unidade: (movimento?.insumo.unidadeMedida ?? "UN") as UnidadeDeMedida,
      rotulo:
        movimento?.insumo.unidadeRotulo ??
        movimento?.insumo.unidadeMedida ??
        "UN",
      milesimos: emMilesimos(r.quantidadeProduzida),
      custoCentavos: verCustos ? emCentavos(r.custoTotal) : null,
      custoUnitarioExato: verCustos ? emCustoExato(r.custoUnitario) : null,
    };
  });

  const listaDeEntradas = [...entradas.values()];
  const { rendimentoBps } = rendimentoDaProducao(listaDeEntradas, saidas);
  const soma = (
    campo: "custoDosInsumos" | "custoDaPerdaExtraordinaria" | "custoTotal",
  ) =>
    verCustos ? ordenados.reduce((s, r) => s + emCentavos(r[campo]), 0) : null;

  return {
    id: principal.id,
    lote: loteDaChave(principal.chave),
    ocorridaEm: principal.ocorridaEm,
    descricao: principal.descricao,
    observacao: principal.observacao,
    local: principal.local.nome,
    status: principal.status,
    estornadaEm: principal.estornadaEm,
    motivoEstorno: principal.motivoEstorno,
    registradaPor: principal.registradaPorId
      ? (nomes.get(principal.registradaPorId) ?? null)
      : null,
    entradas: listaDeEntradas,
    saidas,
    rendimentoBps,
    rendimentoEsperadoBps: principal.rendimentoEsperadoBps,
    desvioBps:
      rendimentoBps !== null && principal.rendimentoEsperadoBps !== null
        ? rendimentoBps - principal.rendimentoEsperadoBps
        : null,
    custoDosInsumosCentavos: soma("custoDosInsumos"),
    custoDaPerdaCentavos: soma("custoDaPerdaExtraordinaria"),
    custoTotalCentavos: soma("custoTotal"),
  };
}

async function nomesDe(registros: RegistroLido[]) {
  const ids = [
    ...new Set(
      registros.map((r) => r.registradaPorId).filter((v): v is string => !!v),
    ),
  ];
  if (ids.length === 0) return new Map<string, string>();
  const usuarios = await db.usuario.findMany({
    where: { id: { in: ids } },
    select: { id: true, nome: true },
  });
  return new Map(usuarios.map((u) => [u.id, u.nome]));
}

/** As produções da loja, da mais recente para a mais antiga. */
export async function listarProducoes(
  contexto: ContextoSessao,
  filtro: { de?: Date; ate?: Date; limite?: number } = {},
): Promise<ProducaoNaLista[]> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const registros = await db.producao.findMany({
    where: {
      unidadeId: unidade.id,
      ...(filtro.de || filtro.ate
        ? {
            ocorridaEm: {
              ...(filtro.de ? { gte: filtro.de } : {}),
              ...(filtro.ate ? { lte: filtro.ate } : {}),
            },
          }
        : {}),
    },
    include: incluirNaLeitura,
    orderBy: [{ ocorridaEm: "desc" }, { criadoEm: "desc" }],
    // Registros, não lotes: uma produção de três saídas ocupa três.
    take: filtro.limite ?? 300,
  });

  const lotes = new Map<string, RegistroLido[]>();
  for (const r of registros) {
    const lote = loteDaChave(r.chave);
    lotes.set(lote, [...(lotes.get(lote) ?? []), r]);
  }

  const nomes = await nomesDe(registros);
  const verCustos = pode(contexto, "estoque.custos");
  return [...lotes.values()].map((grupo) => montar(grupo, verCustos, nomes));
}

export async function obterProducao(
  contexto: ContextoSessao,
  id: string,
): Promise<ProducaoNaLista | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const alvo = await db.producao.findFirst({
    where: { id, unidadeId: unidade.id },
    select: { chave: true },
  });
  if (!alvo) return null;
  const lote = loteDaChave(alvo.chave);

  const registros = (
    await db.producao.findMany({
      where: {
        unidadeId: unidade.id,
        chave: { startsWith: prefixoDoLote(lote) },
      },
      include: incluirNaLeitura,
    })
  ).filter((r) => loteDaChave(r.chave) === lote);

  return montar(
    registros,
    pode(contexto, "estoque.custos"),
    await nomesDe(registros),
  );
}
