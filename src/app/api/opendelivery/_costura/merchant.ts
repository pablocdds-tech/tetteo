import {
  esquemaDadosLojaOd,
  faltasDaLoja,
} from "@/connectors/opendelivery/loja";
import {
  montarMerchant,
  type ResultadoMerchantOd,
} from "@/connectors/opendelivery/merchant";
import { cardapioParaAplicativos } from "@/modules/pdv/services/pedidos-aplicativo";
import { db } from "@/server/db";

type Escopo = { organizacaoId: string; unidadeId: string };

const SEM_UNIDADE = "Esta unidade não está ativa.";

/** O que a unidade tem hoje para publicar: loja, CNPJ e cardápio do PDV. */
async function carregar({ organizacaoId, unidadeId }: Escopo) {
  const [loja, unidade, cardapio] = await Promise.all([
    db.openDeliveryLoja.findUnique({
      where: { organizacaoId_unidadeId: { organizacaoId, unidadeId } },
      select: { merchantId: true, dados: true },
    }),
    db.unidade.findFirst({
      where: { id: unidadeId, organizacaoId },
      select: { documento: true },
    }),
    cardapioParaAplicativos({ organizacaoId, unidadeId }),
  ]);
  return { loja, documento: unidade?.documento ?? null, cardapio };
}

/**
 * Monta o documento `Merchant` de uma conexão. As fotos saem pela rota
 * `foto/<arquivo>` da própria conexão, que só serve a vitrine daquela unidade.
 */
export async function montarMerchantDaConexao(
  escopo: Escopo & { conexaoId: string },
  origem: string,
): Promise<ResultadoMerchantOd> {
  const { loja, documento, cardapio } = await carregar(escopo);
  if (!cardapio) return { ok: false, faltas: [SEM_UNIDADE] };
  if (!loja)
    return {
      ok: false,
      faltas: faltasDaLoja({ documento, dados: null, cardapio }),
    };
  // A forma dos dados é conferida lá dentro; aqui só se garante que é a desta versão.
  const dados = esquemaDadosLojaOd.safeParse(loja.dados);
  return montarMerchant({
    merchantId: loja.merchantId,
    documento,
    dados: dados.success ? dados.data : loja.dados,
    cardapio,
    urlDaFoto: (arquivoId) =>
      `${origem}/api/opendelivery/${escopo.conexaoId}/foto/${encodeURIComponent(arquivoId)}`,
    agora: new Date(),
  });
}

/** Para a tela: o que ainda falta para o cardápio poder ser publicado. */
export async function faltasDaUnidade(escopo: Escopo): Promise<string[]> {
  const { loja, documento, cardapio } = await carregar(escopo);
  if (!cardapio) return [SEM_UNIDADE];
  return faltasDaLoja({ documento, dados: loja?.dados ?? null, cardapio });
}
