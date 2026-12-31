import { readEvolutionMessageMedia } from "@/connectors/whatsapp/atendimento-evolution-midia";
import { criarProvedorEvolution } from "@/connectors/whatsapp/evolution";
import type { ProvedorWhatsapp } from "@/connectors/whatsapp/tipos";
import { ChannelMediaError } from "@/server/atendimento-midia";

/**
 * O EVOLUTION DO DUKE.
 *
 * O Duke fala com a instância dele usando a credencial administrativa do
 * Evolution que já está no ambiente (`AV_EVOLUTION_API_KEY`). Nenhuma chave é
 * digitada nem guardada no banco. O App do Duke não importa o conector: quem
 * o entrega é esta costura.
 */

export type ProvedorDoCanal = (canal: {
  instancia: string;
}) => ProvedorWhatsapp | null;

type Ambiente = Record<string, string | undefined>;

export function provedorDoAmbiente(
  env: Ambiente = process.env,
): ProvedorDoCanal {
  return (canal) => {
    const url = env.EVOLUTION_URL?.trim();
    const chave = env.AV_EVOLUTION_API_KEY?.trim();
    if (!url || !chave) return null;
    return criarProvedorEvolution({ url, instancia: canal.instancia, chave });
  };
}

/**
 * O ÁUDIO OU A FOTO DE UMA MENSAGEM.
 *
 * O Duke pede ao Evolution o arquivo pelo identificador da mensagem que a
 * própria instância guardou: nunca por endereço, chave de mídia ou caminho
 * vindos de quem enviou. Os bytes são conferidos (tipo e tamanho) antes de
 * voltar, e não são gravados em lugar nenhum. Áudio: até 16 MB. Imagem: JPG,
 * PNG ou WebP, até 5 MB.
 */
export type MidiaBaixada =
  | { tipo: "ok"; bytes: Uint8Array; arquivo: string }
  | { tipo: "falha"; motivo: "indisponivel" | "grande-demais" | "formato" };

export type MidiaDoCanal = (
  canal: { instancia: string },
  pedido: { idMensagem: string; tipo: "AUDIO" | "IMAGEM" },
) => Promise<MidiaBaixada>;

export function midiaDoAmbiente(env: Ambiente = process.env): MidiaDoCanal {
  return async (canal, pedido) => {
    const url = env.EVOLUTION_URL?.trim().replace(/\/+$/, "");
    const chave = env.AV_EVOLUTION_API_KEY?.trim();
    if (!url || !chave) return { tipo: "falha", motivo: "indisponivel" };
    try {
      const midia = await readEvolutionMessageMedia(
        {
          settings: { url, instance: canal.instancia },
          secrets: { apiKey: chave },
        },
        {
          providerMessageId: pedido.idMensagem,
          kind: pedido.tipo === "IMAGEM" ? "IMAGE" : "AUDIO",
        },
      );
      return { tipo: "ok", bytes: midia.bytes, arquivo: midia.contentType };
    } catch (erro) {
      // O erro do provedor pode trazer credencial ou conteúdo: só o código sai.
      const codigo = erro instanceof ChannelMediaError ? erro.code : null;
      return {
        tipo: "falha",
        motivo:
          codigo === "MEDIA_LIMIT"
            ? "grande-demais"
            : codigo === "MEDIA_TYPE"
              ? "formato"
              : "indisponivel",
      };
    }
  };
}

/** O Duke só precisa saber das mensagens que chegam. */
export const EVENTOS_DO_DUKE = ["MESSAGES_UPSERT"] as const;

/**
 * O endereço público do webhook do Duke. Só existe com `APP_URL` em https e
 * sem credencial, consulta ou fragmento: o Evolution chama pela internet.
 */
export function enderecoDoWebhook(
  canalId: string,
  env: Ambiente = process.env,
): string | null {
  try {
    const base = new URL(env.APP_URL ?? "");
    if (
      base.protocol !== "https:" ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    ) {
      return null;
    }
    return `${base.origin}/api/duke/whatsapp/${canalId}`;
  } catch {
    return null;
  }
}
