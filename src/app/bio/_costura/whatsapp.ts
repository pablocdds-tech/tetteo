import { criarProvedorEvolution } from "@/connectors/whatsapp/evolution";
import { numeroAindaServe, type Enviar } from "@/modules/links/services/avisos";
import { liveChannelConfiguration } from "@/server/atendimento-contas";
import {
  acceptedEvolutionUrl,
  reservedEvolutionInstance,
} from "@/server/atendimento-credenciais";

/**
 * O WHATSAPP DOS AVISOS DE RESERVA.
 *
 * O App escolhe o número; esta costura entrega o conector, com a credencial que
 * o atendimento já guarda cifrada. Tudo é conferido de novo a cada envio: o
 * número pode ter sido trocado, desligado ou virado particular.
 */
export const enviarPeloAtendimento: Enviar = async (canal, numero, texto) => {
  const recusa = (motivo: string) => ({ tipo: "nao-chegou" as const, motivo });
  if (!(await numeroAindaServe(canal)))
    return recusa("O número escolhido não pode mais enviar avisos.");
  const c = await liveChannelConfiguration(canal.canalId).catch(() => null);
  if (
    !c ||
    c.provider !== "EVOLUTION" ||
    c.organizationId !== canal.organizacaoId ||
    c.storeId !== canal.unidadeId ||
    !c.secrets.apiKey ||
    !acceptedEvolutionUrl(c.settings.url) ||
    reservedEvolutionInstance(c.settings.url, c.settings.instance)
  )
    return recusa("O número escolhido não está pronto para enviar.");
  const r = await criarProvedorEvolution({
    url: c.settings.url,
    instancia: c.settings.instance,
    chave: c.secrets.apiKey,
  }).enviarMensagem({ para: numero, texto });
  if (r.tipo === "aceito") return { tipo: "aceito", idMensagem: r.idMensagem };
  // Recusado chegou e foi negado: com certeza o cliente não recebeu.
  return r.tipo === "incerto" ? r : recusa(r.motivo);
};
