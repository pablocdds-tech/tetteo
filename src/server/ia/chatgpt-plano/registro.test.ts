import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { assinarIdToken, registroDeTeste } from "./integracao/chaves-de-teste";
import { montarRegistro, registroDeCredencial } from "./registro";

describe("o registro de credencial", () => {
  it("aceita o registro completo", () => {
    assert.equal(
      registroDeCredencial.safeParse(registroDeTeste()).success,
      true,
    );
  });

  it("recusa o client_id de registro, campo sobrando e token curto", () => {
    const recusa = (dados: unknown) =>
      assert.equal(registroDeCredencial.safeParse(dados).success, false);
    recusa(registroDeTeste({ client_id: "dynamic_agent_client" }));
    recusa({ ...registroDeTeste(), extra: 1 });
    recusa(registroDeTeste({ access_token: "curto" }));
    recusa(registroDeTeste({ ext_agent_host_id: "meu-notebook" }));
    recusa(registroDeTeste({ scopes: [] }));
  });

  it("é montado a partir da resposta de tokens e da identidade validada", () => {
    const agora = new Date("2026-12-30T12:00:00.000Z");
    const idToken = assinarIdToken();
    const registro = montarRegistro({
      tokens: {
        accessToken: "a".repeat(40),
        refreshToken: "r".repeat(40),
        idToken,
        expiraEmSegundos: 3600,
        escopos: ["openid", "chatgpt.tokens.use.direct"],
        renovarAPartirDe: new Date("2026-12-30T12:50:00.000Z"),
      },
      identidade: { sujeito: "sujeito-1", email: "dono@exemplo.test" },
      clientId: "oaiapp_abc",
      hostId: "urn:uuid:11111111-1111-4111-8111-111111111111",
      agora,
    });
    assert.deepEqual(registro, {
      email: "dono@exemplo.test",
      issuer: "https://auth.openai.com",
      subject: "sujeito-1",
      client_id: "oaiapp_abc",
      ext_agent_host_id: "urn:uuid:11111111-1111-4111-8111-111111111111",
      id_token: idToken,
      access_token: "a".repeat(40),
      refresh_token: "r".repeat(40),
      token_type: "Bearer",
      expires_in: 3600,
      scopes: ["openid", "chatgpt.tokens.use.direct"],
      saved_at: "2026-12-30T12:00:00.000Z",
      earliest_refresh_at: "2026-12-30T12:50:00.000Z",
    });
    assert.equal(registroDeCredencial.safeParse(registro).success, true);
  });

  it("sem ID token na resposta, não monta", () => {
    assert.throws(() =>
      montarRegistro({
        tokens: {
          accessToken: "a".repeat(40),
          refreshToken: "r".repeat(40),
          idToken: null,
          expiraEmSegundos: 3600,
          escopos: ["openid"],
          renovarAPartirDe: null,
        },
        identidade: { sujeito: "s", email: null },
        clientId: "oaiapp_abc",
        hostId: "urn:uuid:11111111-1111-4111-8111-111111111111",
        agora: new Date(),
      }),
    );
  });
});
