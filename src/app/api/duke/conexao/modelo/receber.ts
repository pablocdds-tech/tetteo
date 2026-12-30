import { modeloDoDuke } from "@/modules/duke/services/modelo";
import type { ModeloDisponivel } from "@/server/ia/chatgpt-plano/modelos";

import { abrirPortaInterna, responder } from "../../_costura/porta-interna";

/**
 * A PORTA DO MODELO — depois das travas da porta interna:
 *
 *   ...  as recusas das regras (formato, dono, conexão, modelo fora da lista)
 *   200  a lista da conta e o modelo em uso; com `modelo` no pedido, gravado
 */

export const LIMITE_DO_CORPO = 4_096;

export async function receberModelo(
  request: Request,
  deps: {
    arquivoDoSegredo?: string;
    modelos?: (conexaoId: string) => Promise<ModeloDisponivel[]>;
  } = {},
): Promise<Response> {
  const porta = await abrirPortaInterna(request, {
    limite: LIMITE_DO_CORPO,
    arquivoDoSegredo: deps.arquivoDoSegredo,
  });
  if (!porta.ok) return porta.resposta;

  const resultado = await modeloDoDuke(porta.corpo, { modelos: deps.modelos });
  if (!resultado.ok) {
    console.warn(`[duke] modelo recusado (${resultado.status})`);
    return responder(resultado.status, {
      ok: false,
      erro: resultado.erro,
      ...(resultado.disponiveis ? { disponiveis: resultado.disponiveis } : {}),
    });
  }
  if (resultado.mudou) console.info("[duke] modelo escolhido");
  return responder(200, resultado);
}
