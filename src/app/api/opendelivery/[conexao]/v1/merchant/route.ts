import { responderMerchantOd } from "@/connectors/opendelivery/recebimento";
import { freioOd } from "../../../_costura/freio";
import { montarMerchantDaConexao } from "../../../_costura/merchant";
import { origemPublicaOd } from "../../../_costura/origem";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET: o cardápio e os dados da loja, para o aplicativo dono da chave. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ conexao: string }> },
) {
  const limite = freioOd("merchant", request);
  if (limite) return limite;
  const { conexao } = await params;
  const origem = origemPublicaOd(request);
  return responderMerchantOd(request, conexao, async (escopo) => {
    if (!origem) throw new Error("origem");
    return montarMerchantDaConexao(escopo, origem);
  });
}
