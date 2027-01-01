import { isIP } from "node:net";

/** Erro do conector Open Delivery. A mensagem é segura para a tela. */
export class ErroOd extends Error {
  constructor(
    public readonly codigo: string,
    mensagem: string,
    /** Só para `limite`: quanto esperar antes de tentar de novo. */
    public readonly esperarMs?: number,
  ) {
    super(mensagem);
  }
}

/** Versão do contrato que este conector fala. */
export const VERSAO_OD = "1.7.1";
/** Segundos que o aplicativo pode guardar o cardápio antes de ler de novo. */
export const TTL_OD = 600;
/** Concessão do trabalhador sobre uma conexão. */
export const CONCESSAO_OD_MS = 45_000;
/** Tamanho máximo do aviso recebido em `/v1/newEvent`. */
export const LIMITE_EVENTO_OD = 16_384;
/** Prazo para o aplicativo terminar de mandar o corpo do aviso. */
export const PRAZO_LEITURA_OD_MS = 1_500;
/** Prazo para gravar o aviso antes de responder 503. */
export const PRAZO_GRAVACAO_OD_MS = 2_500;
/** Tamanho máximo de qualquer resposta do aplicativo. */
export const LIMITE_RESPOSTA_OD = 1_000_000;
/** Prazo de cada chamada ao aplicativo. */
export const PRAZO_CHAMADA_OD_MS = 10_000;
/** Validade presumida do token quando o aplicativo não informa. */
export const VALIDADE_PADRAO_TOKEN_OD_S = 300;
/** Folga antes do vencimento do token. */
export const FOLGA_TOKEN_OD_MS = 60_000;
/** Teto para o `Retry-After` de um 429. */
export const TETO_ESPERA_OD_MS = 300_000;
/** Intervalo entre duas consultas de `events:polling`. */
export const INTERVALO_POLLING_OD_MS = 30_000;
export const EVENTOS_POR_PASSAGEM_OD = 5;
export const ACOES_POR_PASSAGEM_OD = 10;
/** Depois disso, erro de contrato ou de permissão vira FALHOU. */
export const TENTATIVAS_ACAO_OD = 5;
/** Depois disso, um evento que não se resolve vira FALHOU. */
export const TENTATIVAS_EVENTO_OD = 12;

/** `min(30 min, 15 s * 2^tentativas)`. */
export function esperaOd(tentativas: number) {
  return Math.min(1_800_000, 15_000 * 2 ** Math.min(tentativas, 10));
}

function ipv4Interno(host: string) {
  const [a, b] = host.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}
function ipv6Interno(host: string) {
  const h = host.toLowerCase();
  // Loopback, não especificado, mapeado em IPv4, NAT64, local único, enlace local.
  return (
    h === "::1" ||
    h === "::" ||
    h.startsWith("::ffff:") ||
    h.startsWith("64:ff9b:") ||
    /^f[cd]/.test(h) ||
    /^fe[89ab]/.test(h) ||
    h.startsWith("ff")
  );
}

/**
 * Confere o endereço do aplicativo e devolve a base sem barra no fim.
 *
 * Só `https`, sem usuário e senha, sem consulta nem fragmento, e nunca um IP
 * literal de rede interna. Em teste (`NODE_ENV === "test"`) aceita também
 * `http://127.0.0.1:<porta>`, que é onde o simulador escuta.
 */
export function validarUrlOd(valor: string): string {
  const invalida = () =>
    new ErroOd(
      "endereco",
      "Informe um endereço https público do aplicativo, sem usuário, senha ou parâmetros.",
    );
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    throw invalida();
  }
  if (url.username || url.password || url.search || url.hash) throw invalida();
  if (valor.includes("?") || valor.includes("#")) throw invalida();
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const simulador =
    process.env.NODE_ENV === "test" &&
    url.protocol === "http:" &&
    host === "127.0.0.1" &&
    url.port !== "";
  if (!simulador) {
    if (url.protocol !== "https:") throw invalida();
    const tipo = isIP(host);
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      (tipo === 4 && ipv4Interno(host)) ||
      (tipo === 6 && ipv6Interno(host))
    )
      throw invalida();
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}
