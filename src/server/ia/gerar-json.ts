import { z } from "zod";

/**
 * Pede ao Gemini uma resposta em um formato fixo. Devolve nulo em qualquer
 * falha: quem chama precisa ter o que mostrar sem a IA.
 *
 * O que vai em `dados` sai do sistema. Não mande nome, telefone ou texto de
 * cliente.
 */
export async function gerarJson<T extends z.ZodType>(
  pedido: { instrucao: string; dados: unknown; esquema: T },
  dependencias: {
    env?: Record<string, string | undefined>;
    fetch?: typeof fetch;
  } = {},
): Promise<z.infer<T> | null> {
  const env = dependencias.env ?? process.env;
  const chaves = (env.GEMINI_API_KEYS?.trim() || env.GEMINI_API_KEY || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const modelo = env.GEMINI_MODELO?.trim() ?? "";
  if (!chaves.length || !/^[A-Za-z0-9._-]+$/.test(modelo)) return null;
  const corpo = JSON.stringify({
    systemInstruction: { parts: [{ text: pedido.instrucao }] },
    contents: [
      { role: "user", parts: [{ text: JSON.stringify(pedido.dados) }] },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: z.toJSONSchema(pedido.esquema),
      maxOutputTokens: 6000,
    },
  });
  // Outra chave só quando o problema pode ser da chave. No máximo duas.
  for (const chave of chaves.slice(0, 2)) {
    try {
      const resposta = await (dependencias.fetch ?? fetch)(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": chave,
          },
          body: corpo,
          signal: AbortSignal.timeout(30_000),
          cache: "no-store",
        },
      );
      if (!resposta.ok) {
        if ([401, 403, 429].includes(resposta.status)) continue;
        return null;
      }
      const bruto = (await resposta.json()) as {
        candidates?: {
          finishReason?: string;
          content?: { parts?: { text?: string; thought?: boolean }[] };
        }[];
      };
      const candidato = bruto.candidates?.[0];
      if (candidato?.finishReason !== "STOP") return null;
      const texto = (candidato.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("");
      const lido = pedido.esquema.safeParse(JSON.parse(texto));
      return lido.success ? lido.data : null;
    } catch {
      // Sem registrar corpo, chave nem a mensagem do provedor.
      return null;
    }
  }
  return null;
}
