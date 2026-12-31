import "server-only";
import type { ResultadoDoEnvio } from "@/domain/avisos";

/**
 * Envio de texto pela Evolution API, a mesma que o Tetteo usa
 * (POST /message/sendText/<instância>, cabeçalho apikey).
 *
 * Configuração só por variável de ambiente, nunca pelo painel:
 *   WHATSAPP_EVOLUTION_URL        endereço da Evolution (https)
 *   WHATSAPP_EVOLUTION_INSTANCIA  nome da instância (o número que envia)
 *   WHATSAPP_EVOLUTION_CHAVE      chave da API
 * Sem as três, o envio fica desligado e nada sai.
 */
type Config = {
  url: string;
  instancia: string;
  chave: string;
  prazoMs: number;
};

function configuracao(): Config | null {
  const url = (process.env.WHATSAPP_EVOLUTION_URL ?? "").replace(/\/+$/, "");
  const instancia = process.env.WHATSAPP_EVOLUTION_INSTANCIA ?? "";
  const chave = process.env.WHATSAPP_EVOLUTION_CHAVE ?? "";
  if (!url || !instancia || !chave) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  // A chave vai no cabeçalho: só por https. http vale apenas para a própria máquina (testes).
  const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local))
    return null;
  if (!/^[\w.-]{1,80}$/.test(instancia)) return null;
  const prazo = Number(process.env.WHATSAPP_PRAZO_MS);
  return {
    url,
    instancia,
    chave,
    prazoMs: prazo >= 500 && prazo <= 30_000 ? prazo : 8000,
  };
}

export const whatsappLigado = () => configuracao() !== null;

export async function enviarWhatsapp(
  numero: string,
  texto: string,
): Promise<ResultadoDoEnvio> {
  const c = configuracao();
  if (!c)
    return {
      tipo: "desligado",
      motivo: "O envio automático não está configurado no servidor.",
    };
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), c.prazoMs);
  let resposta: Response;
  try {
    resposta = await fetch(
      `${c.url}/message/sendText/${encodeURIComponent(c.instancia)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: c.chave },
        // linkPreview desligado: o aviso não leva link, e a Evolution não busca página nenhuma
        body: JSON.stringify({
          number: numero,
          text: texto,
          linkPreview: false,
        }),
        signal: controle.signal,
        redirect: "error",
      },
    );
  } catch (e) {
    // Estourou o prazo depois de o pedido sair: a mensagem pode ter sido enviada.
    if ((e as Error).name === "AbortError")
      return { tipo: "incerto", motivo: "A Evolution demorou a responder." };
    // Não conectou: com certeza não saiu.
    return {
      tipo: "nao-chegou",
      motivo: "Não foi possível falar com a Evolution.",
    };
  } finally {
    clearTimeout(relogio);
  }
  if (resposta.status === 200 || resposta.status === 201) {
    const corpo = (await resposta.json().catch(() => null)) as {
      key?: { id?: unknown };
    } | null;
    const id = corpo?.key?.id;
    if (typeof id === "string" && id)
      return { tipo: "aceito", idMensagem: id.slice(0, 80) };
    return {
      tipo: "incerto",
      motivo: "A Evolution respondeu sem o identificador da mensagem.",
    };
  }
  // 5xx: a Evolution recebeu o pedido e falhou no meio; não dá para garantir que não saiu.
  if (resposta.status >= 500)
    return {
      tipo: "incerto",
      motivo: `A Evolution respondeu com erro ${resposta.status}.`,
    };
  const motivo =
    resposta.status === 401 || resposta.status === 403
      ? "A Evolution recusou a chave."
      : resposta.status === 404
        ? "A instância não existe na Evolution."
        : `A Evolution recusou o envio (${resposta.status}).`;
  return { tipo: "nao-chegou", motivo };
}
