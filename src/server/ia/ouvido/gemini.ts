import type {
  AudioParaOuvir,
  FalhaDoOuvido,
  Ouvido,
  Transcricao,
} from "./tipos";

/**
 * O OUVIDO PELO GEMINI.
 *
 * Uma chamada só, sem estado: o áudio vai dentro do pedido, com `store: false`
 * para o Google não guardar a interação, e a resposta traz o texto. A forma do
 * pedido e da resposta é a que a documentação da transcrição mostra e a que a
 * prova do marco 4 confirmou com a chave do servidor.
 *
 * As chaves são as que o servidor já usa (`GEMINI_API_KEYS`). Na faixa
 * gratuita o Google pode usar o conteúdo para melhorar os produtos dele; na
 * paga, não. Passar de uma para a outra é trocar a chave, não o código.
 *
 * Nada daqui vai para log: nem a chave, nem o áudio, nem o texto.
 */

/** O modelo do desenho (§8), visto na conta do servidor. Trocável pelo ambiente. */
export const MODELO_PADRAO_DO_OUVIDO = "gemini-transcribe-1";

const ENDERECO =
  "https://generativelanguage.googleapis.com/v1beta/interactions";

/** O dono fala português do Brasil: dizer isso evita trocar de idioma num áudio curto. */
const IDIOMA = "pt-BR";

/** A escuta acontece dentro da reserva do lote: não pode esperar à toa. */
export const TEMPO_DO_OUVIDO_MS = 30_000;

/**
 * O pedido inteiro cabe em 20 MB no Google, e o áudio vai em base64 (um terço
 * maior). Doze megas de arquivo é o que passa com folga.
 */
export const LIMITE_DO_OUVIDO_BYTES = 12 * 1024 * 1024;

/** O nome que o Google dá a cada tipo que os bytes atestam. */
const TIPO_NO_GOOGLE: Record<string, string> = {
  "audio/ogg": "audio/ogg",
  "audio/mpeg": "audio/mpeg",
  "audio/mp4": "audio/m4a",
  "audio/wav": "audio/wav",
};

type Buscar = typeof fetch;

/** O que fazer com uma resposta que não é 200. */
function lerRecusa(
  status: number,
  corpo: string,
): { falha: FalhaDoOuvido; outraChave: boolean } {
  if (status === 429) return { falha: "limite", outraChave: true };
  // Chave inválida chega como 400, com o motivo no corpo; revogada ou sem
  // permissão, como 401 ou 403. Nos três casos outra chave pode servir.
  if (
    status === 401 ||
    status === 403 ||
    (status === 400 && corpo.includes("API_KEY_INVALID"))
  ) {
    return { falha: "credencial", outraChave: true };
  }
  // Pedido recusado pelo conteúdo: erraria igual em qualquer chave.
  if (status === 400 || status === 413 || status === 415 || status === 422) {
    return { falha: "audio-invalido", outraChave: false };
  }
  return { falha: "indisponivel", outraChave: false };
}

/** O texto está nos passos de saída do modelo; o resto da resposta não interessa. */
function lerTexto(dados: unknown): string | null {
  if (!dados || typeof dados !== "object") return null;
  const { status, steps } = dados as { status?: unknown; steps?: unknown };
  if (status !== "completed") return null;
  if (steps === undefined) return "";
  if (!Array.isArray(steps)) return null;
  const pedacos: string[] = [];
  for (const passo of steps) {
    const { type, content } = (passo ?? {}) as {
      type?: unknown;
      content?: unknown;
    };
    if (type !== "model_output" || !Array.isArray(content)) continue;
    for (const parte of content) {
      const { type: tipo, text } = (parte ?? {}) as {
        type?: unknown;
        text?: unknown;
      };
      if (tipo === "text" && typeof text === "string") pedacos.push(text);
    }
  }
  return pedacos.join(" ").replace(/\s+/g, " ").trim();
}

export function criarOuvidoGemini(d: {
  chaves: string[];
  modelo: string;
  buscar?: Buscar;
  agora?: () => number;
}): Ouvido {
  const buscar = d.buscar ?? fetch;
  const agora = d.agora ?? (() => Date.now());
  const chaves = d.chaves.map((c) => c.trim()).filter(Boolean);
  const modelo = d.modelo.trim();
  // Onde a próxima chamada começa: as chaves se revezam.
  let proxima = 0;

  return {
    async transcrever(audio: AudioParaOuvir): Promise<Transcricao> {
      if (chaves.length === 0 || !/^[\w.-]{1,80}$/.test(modelo)) {
        return { tipo: "falha", motivo: "nao-configurado" };
      }
      const tipo = TIPO_NO_GOOGLE[audio.tipo];
      if (!tipo || audio.bytes.length === 0) {
        return { tipo: "falha", motivo: "audio-invalido" };
      }
      if (audio.bytes.length > LIMITE_DO_OUVIDO_BYTES) {
        return { tipo: "falha", motivo: "grande-demais" };
      }

      const corpo = JSON.stringify({
        model: modelo,
        // Nada fica guardado no Google para ser consultado depois.
        store: false,
        input: [
          {
            type: "audio",
            data: Buffer.from(audio.bytes).toString("base64"),
            mime_type: tipo,
          },
        ],
        generation_config: {
          transcription_config: { language_codes: [IDIOMA] },
        },
      });

      const inicio = agora();
      let ultima: FalhaDoOuvido = "indisponivel";
      // Cada chave leva no máximo uma tentativa.
      for (let i = 0; i < chaves.length; i++) {
        const chave = chaves[(proxima + i) % chaves.length];
        let resposta: Response;
        try {
          resposta = await buscar(ENDERECO, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": chave,
            },
            body: corpo,
            signal: AbortSignal.timeout(TEMPO_DO_OUVIDO_MS),
            redirect: "error",
            cache: "no-store",
          });
        } catch {
          // Rede ou tempo esgotado não são culpa da chave: insistir em outra
          // só gastaria o tempo da reserva.
          return { tipo: "falha", motivo: "indisponivel" };
        }

        if (!resposta.ok) {
          const recusa = lerRecusa(
            resposta.status,
            await resposta.text().catch(() => ""),
          );
          ultima = recusa.falha;
          if (recusa.outraChave) continue;
          return { tipo: "falha", motivo: recusa.falha };
        }

        proxima = (proxima + i + 1) % chaves.length;
        const texto = lerTexto(await resposta.json().catch(() => null));
        if (texto === null) return { tipo: "falha", motivo: "indisponivel" };
        const duracaoMs = agora() - inicio;
        return texto
          ? { tipo: "ok", texto, modelo, duracaoMs }
          : { tipo: "vazio", modelo, duracaoMs };
      }
      return { tipo: "falha", motivo: ultima };
    },
  };
}

/** O ouvido com o que já está no ambiente do servidor. Sem chave, não ouve. */
export function ouvidoDoAmbiente(
  env: Record<string, string | undefined> = process.env,
): Ouvido {
  return criarOuvidoGemini({
    chaves: (env.GEMINI_API_KEYS ?? env.GEMINI_API_KEY ?? "").split(","),
    modelo: env.DUKE_TRANSCRICAO_MODELO?.trim() || MODELO_PADRAO_DO_OUVIDO,
  });
}
