import { db } from "@/server/db";
import { contextoOd, decifrarOd } from "./seguranca";
import {
  receberEventoOdCom,
  responderMerchantOdCom,
  type MontarMerchantOd,
  type PortasDoAvisoOd,
} from "./webhook";

/**
 * AS DUAS ROTAS DE MÁQUINA, LIGADAS AO BANCO.
 *
 * Os arquivos de rota só repassam `request` e o id da conexão. O limite por
 * endereço (`freio-por-endereco`) fica na rota, antes de chegar aqui.
 */

const unidadeAtiva = {
  ativa: true,
  excluidoEm: null,
  organizacao: { ativa: true, excluidoEm: null },
} as const;

const portasDoAviso: PortasDoAvisoOd = {
  async carregar(conexaoId) {
    const conexao = await db.openDeliveryConexao.findFirst({
      where: { id: conexaoId, ativa: true, unidade: unidadeAtiva },
      select: {
        id: true,
        organizacaoId: true,
        unidadeId: true,
        appId: true,
        clientSecretCifrado: true,
      },
    });
    if (!conexao?.clientSecretCifrado) return null;
    const loja = await db.openDeliveryLoja.findUnique({
      where: {
        organizacaoId_unidadeId: {
          organizacaoId: conexao.organizacaoId,
          unidadeId: conexao.unidadeId,
        },
      },
      select: { merchantId: true },
    });
    if (!loja) return null;
    return {
      merchantId: loja.merchantId,
      appId: conexao.appId,
      clientSecret: decifrarOd(
        conexao.clientSecretCifrado,
        contextoOd(conexao, conexao.id, "segredo"),
      ),
    };
  },
  async gravar(conexaoId, evento) {
    await db.$transaction(
      async (tx) => {
        const conexao = await tx.openDeliveryConexao.findFirst({
          where: { id: conexaoId, ativa: true, unidade: unidadeAtiva },
          select: { id: true, organizacaoId: true, unidadeId: true },
        });
        if (!conexao) throw new Error("conexao");
        // Repetido não grava de novo e não é erro: o aplicativo recebe 204.
        await tx.openDeliveryEvento.createMany({
          skipDuplicates: true,
          data: [
            {
              organizacaoId: conexao.organizacaoId,
              unidadeId: conexao.unidadeId,
              conexaoId: conexao.id,
              eventId: evento.eventId,
              origem: "WEBHOOK",
              tipo: evento.eventType,
              orderId: evento.orderId,
              ocorridoEm: new Date(evento.createdAt),
            },
          ],
        });
        await tx.openDeliveryConexao.updateMany({
          where: {
            id: conexao.id,
            organizacaoId: conexao.organizacaoId,
            unidadeId: conexao.unidadeId,
          },
          data: { ultimoEventoEm: new Date() },
        });
      },
      { timeout: 2000, maxWait: 500 },
    );
  },
};

/** `POST /api/opendelivery/<conexao>/v1/newEvent`. */
export function receberEventoOd(
  request: Request,
  conexaoId: string,
): Promise<Response> {
  return receberEventoOdCom(request, conexaoId, portasDoAviso);
}

/** `GET /api/opendelivery/<conexao>/v1/merchant`. */
export function responderMerchantOd(
  request: Request,
  conexaoId: string,
  montar: MontarMerchantOd,
): Promise<Response> {
  return responderMerchantOdCom(
    request,
    conexaoId,
    async (id) => {
      const conexao = await db.openDeliveryConexao.findFirst({
        where: { id, ativa: true, unidade: unidadeAtiva },
        select: {
          id: true,
          organizacaoId: true,
          unidadeId: true,
          apiKeyHash: true,
        },
      });
      return conexao
        ? {
            organizacaoId: conexao.organizacaoId,
            unidadeId: conexao.unidadeId,
            conexaoId: conexao.id,
            apiKeyHash: conexao.apiKeyHash,
          }
        : null;
    },
    montar,
  );
}

/**
 * A conexão pode servir a foto? Para a rota `foto/<arquivo>`: devolve o escopo
 * da conexão ativa, e a camada de cima confere se o arquivo é da vitrine dela.
 */
export async function escopoDaConexaoOd(conexaoId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(conexaoId)) return null;
  const conexao = await db.openDeliveryConexao.findFirst({
    where: { id: conexaoId, ativa: true, unidade: unidadeAtiva },
    select: { id: true, organizacaoId: true, unidadeId: true },
  });
  return conexao
    ? {
        organizacaoId: conexao.organizacaoId,
        unidadeId: conexao.unidadeId,
        conexaoId: conexao.id,
      }
    : null;
}
