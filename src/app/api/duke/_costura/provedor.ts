import { criarProvedorEvolution } from "@/connectors/whatsapp/evolution";
import type { ProvedorWhatsapp } from "@/connectors/whatsapp/tipos";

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
