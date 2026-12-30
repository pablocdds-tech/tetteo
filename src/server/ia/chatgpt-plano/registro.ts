import { z } from "zod";

import { CLIENTE_DE_REGISTRO, EMISSOR } from "./constantes";
import type { Identidade } from "./id-token";
import type { RespostaDeTokens } from "./tokens";

/**
 * O REGISTRO DE CREDENCIAL — o formato que sai do computador do dono e entra
 * no servidor. Segue o registro local que a documentação da OpenAI descreve.
 *
 * Estrito: campo sobrando é recusado. O que atravessa de uma máquina para a
 * outra é exatamente isto, e nada mais.
 */

const token = z.string().min(20).max(16_384);

export const registroDeCredencial = z
  .object({
    email: z.string().max(320).nullable(),
    issuer: z.literal(EMISSOR),
    subject: z.string().min(1).max(255),
    client_id: z
      .string()
      .min(1)
      .max(255)
      .refine(
        (valor) => valor !== CLIENTE_DE_REGISTRO,
        "o client_id guardado é o emitido, nunca o de registro",
      ),
    ext_agent_host_id: z.string().regex(/^urn:uuid:[0-9a-f-]{36}$/),
    id_token: token,
    access_token: token,
    refresh_token: token,
    token_type: z.literal("Bearer"),
    expires_in: z.number().int().min(1).max(86_400),
    scopes: z.array(z.string().min(1).max(100)).min(1).max(20),
    saved_at: z.iso.datetime(),
    earliest_refresh_at: z.iso.datetime().nullable().optional(),
  })
  .strict();

export type RegistroDeCredencial = z.infer<typeof registroDeCredencial>;

export function montarRegistro(d: {
  tokens: RespostaDeTokens;
  identidade: Identidade;
  clientId: string;
  hostId: string;
  agora: Date;
}): RegistroDeCredencial {
  if (!d.tokens.idToken) {
    throw new Error("a resposta de tokens veio sem ID token");
  }
  return registroDeCredencial.parse({
    email: d.identidade.email,
    issuer: EMISSOR,
    subject: d.identidade.sujeito,
    client_id: d.clientId,
    ext_agent_host_id: d.hostId,
    id_token: d.tokens.idToken,
    access_token: d.tokens.accessToken,
    refresh_token: d.tokens.refreshToken,
    token_type: "Bearer",
    expires_in: d.tokens.expiraEmSegundos,
    scopes: d.tokens.escopos,
    saved_at: d.agora.toISOString(),
    earliest_refresh_at: d.tokens.renovarAPartirDe?.toISOString() ?? null,
  });
}
