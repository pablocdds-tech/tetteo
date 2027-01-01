import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { ClienteOd } from "./client";
import { CONCESSAO_OD_MS, ErroOd, TETO_ESPERA_OD_MS } from "./config";
import {
  codigoDoErroOd,
  UNIDADE_ATIVA_OD,
  type PassagemOd,
  type PortasOd,
} from "./fila-base";
import { consultarEventosOd, processarEventosOd } from "./fila-entrada";
import {
  acompanharVendasOd,
  aceitarRecebidosOd,
  enviarAcoesOd,
} from "./fila-saida";
import { esquemaDadosLojaOd } from "./loja";

export type { PortasOd } from "./fila-base";
export {
  contarPedidosOdDaEquipe,
  encerrarAvisoOd,
  listarPedidosOdDaEquipe,
  pedidoOdDaVenda,
  recusarOd,
  responderCancelamentoOd,
  tentarDeNovoOd,
  type PedidoOdDaEquipe,
} from "./painel";

/**
 * O TRABALHADOR DO OPEN DELIVERY.
 *
 * Uma passagem reserva a conexão por 45 s (concessão, como no Cardápio Web) e
 * faz, em ordem: consulta de eventos, caixa de entrada, aceite, andamento das
 * vendas e caixa de saída. Duas réplicas nunca tratam a mesma conexão juntas.
 */

const livre = () => ({
  OR: [{ concessaoAte: null }, { concessaoAte: { lt: new Date() } }],
});

export async function processarConexaoOd(
  id: string,
  portas: PortasOd,
  buscar: typeof fetch = fetch,
): Promise<void> {
  const dono = randomUUID();
  const reservada = await db.openDeliveryConexao.updateMany({
    where: {
      id,
      ativa: true,
      clientSecretCifrado: { not: "" },
      ...livre(),
      unidade: UNIDADE_ATIVA_OD,
    },
    data: {
      concessaoDono: dono,
      concessaoAte: new Date(Date.now() + CONCESSAO_OD_MS),
    },
  });
  if (!reservada.count) return;
  // O que fica escrito na conexão ao sair: o erro e, se for o caso, a pausa.
  let ultimoErro: string | null = null;
  let pausaAte: Date | null = null;
  let esquecerToken = false;
  try {
    const conexao = await db.openDeliveryConexao.findUniqueOrThrow({
      where: { id },
    });
    const escopo = {
      organizacaoId: conexao.organizacaoId,
      unidadeId: conexao.unidadeId,
    };
    const [loja, unidade] = await Promise.all([
      db.openDeliveryLoja.findUnique({
        where: { organizacaoId_unidadeId: escopo },
        select: { merchantId: true, dados: true },
      }),
      db.unidade.findFirst({
        where: { id: escopo.unidadeId, organizacaoId: escopo.organizacaoId },
        select: { fusoHorario: true },
      }),
    ]);
    if (!loja || !unidade) {
      ultimoErro = "loja";
      pausaAte = new Date(Date.now() + 60_000);
      return;
    }
    const dados = esquemaDadosLojaOd.safeParse(loja.dados);
    const p: PassagemOd = {
      conexao,
      dono,
      escopo,
      merchantId: loja.merchantId,
      fusoHorario: unidade.fusoHorario,
      preparoMinutos: dados.success
        ? dados.data.tempoMedioPreparoMinutos
        : null,
      cliente: new ClienteOd(conexao, {
        buscar,
        guardarToken: async (tokenCifrado, tokenExpiraEm) => {
          await db.openDeliveryConexao.updateMany({
            where: { id, ...escopo, revisao: conexao.revisao },
            data: { tokenCifrado, tokenExpiraEm },
          });
        },
      }),
      portas,
      avisos: [],
    };
    await consultarEventosOd(p);
    await processarEventosOd(p);
    await aceitarRecebidosOd(p);
    await acompanharVendasOd(p);
    await enviarAcoesOd(p);
    ultimoErro = p.avisos[0] ?? null;
  } catch (erro) {
    const codigo = codigoDoErroOd(erro);
    // Concessão perdida: outro trabalhador assumiu, não há o que escrever.
    if (codigo !== "concessao") {
      ultimoErro = codigo;
      // Credencial recusada e limite atingido não melhoram em cinco segundos.
      const espera =
        codigo === "reautenticar"
          ? TETO_ESPERA_OD_MS
          : codigo === "limite" && erro instanceof ErroOd
            ? (erro.esperarMs ?? 60_000)
            : 30_000;
      pausaAte = new Date(Date.now() + espera);
      esquecerToken = codigo === "reautenticar";
    }
  } finally {
    // Sempre solta a concessão. Com pausa, a conexão só volta depois do prazo.
    await db.openDeliveryConexao
      .updateMany({
        where: { id, concessaoDono: dono },
        data: {
          concessaoDono: null,
          concessaoAte: pausaAte,
          ultimoErro,
          ...(esquecerToken ? { tokenCifrado: null, tokenExpiraEm: null } : {}),
        },
      })
      .catch(() => undefined);
  }
}

/** Uma volta do relógio: as conexões livres, da que esperou mais para a menos. */
export async function executarFilaOd(
  portas: PortasOd,
  buscar: typeof fetch = fetch,
): Promise<void> {
  const conexoes = await db.openDeliveryConexao.findMany({
    where: {
      ativa: true,
      clientSecretCifrado: { not: "" },
      ...livre(),
      unidade: UNIDADE_ATIVA_OD,
    },
    select: { id: true },
    orderBy: { atualizadoEm: "asc" },
    take: 10,
  });
  for (const conexao of conexoes)
    await processarConexaoOd(conexao.id, portas, buscar).catch(() =>
      console.error("[opendelivery] Conexão temporariamente indisponível."),
    );
}
