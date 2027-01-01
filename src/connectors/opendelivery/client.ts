import { z } from "zod";
import {
  ErroOd,
  FOLGA_TOKEN_OD_MS,
  LIMITE_RESPOSTA_OD,
  PRAZO_CHAMADA_OD_MS,
  TETO_ESPERA_OD_MS,
  VALIDADE_PADRAO_TOKEN_OD_S,
} from "./config";
import {
  esquemaEventoOd,
  esquemaPedidoOd,
  esquemaTokenOd,
  idOd,
  type EventoOd,
  type PedidoOd,
} from "./schemas";
import { cifrarOd, contextoOd, decifrarOd } from "./seguranca";

/** O que o cliente precisa saber da conexão. Nunca o `orderURL` do evento. */
export type ConexaoDoClienteOd = {
  id: string;
  organizacaoId: string;
  unidadeId: string;
  baseUrl: string;
  authBaseUrl: string | null;
  clientId: string;
  clientSecretCifrado: string;
  tokenCifrado: string | null;
  tokenExpiraEm: Date | null;
};
/** Guarda (ou apaga, com nulos) o token cifrado na linha da conexão. */
export type GuardarTokenOd = (
  tokenCifrado: string | null,
  expiraEm: Date | null,
) => Promise<void>;

export const TIPOS_DE_ACAO_OD = [
  "CONFIRM",
  "READY_FOR_PICKUP",
  "DISPATCH",
  "DELIVERED",
  "REQUEST_CANCELLATION",
  "ACCEPT_CANCELLATION",
  "DENY_CANCELLATION",
] as const;
export type TipoDeAcaoOd = (typeof TIPOS_DE_ACAO_OD)[number];
const CAMINHOS: Record<TipoDeAcaoOd, string> = {
  CONFIRM: "confirm",
  READY_FOR_PICKUP: "readyForPickup",
  DISPATCH: "dispatch",
  DELIVERED: "delivered",
  REQUEST_CANCELLATION: "requestCancellation",
  ACCEPT_CANCELLATION: "acceptCancellation",
  DENY_CANCELLATION: "denyCancellation",
};

type Chamada = {
  metodo: "GET" | "POST";
  url: string;
  cabecalhos?: Record<string, string>;
  corpo?: string;
  /** Ações respondem sem conteúdo útil: o corpo é descartado. */
  semResposta?: boolean;
};

export class ClienteOd {
  private readonly buscar: typeof fetch;
  private readonly guardar: GuardarTokenOd;
  private readonly agora: () => Date;
  private tokenCifrado: string | null;
  private tokenExpiraEm: Date | null;

  constructor(
    private readonly conexao: ConexaoDoClienteOd,
    opcoes: {
      buscar?: typeof fetch;
      guardarToken?: GuardarTokenOd;
      agora?: () => Date;
    } = {},
  ) {
    this.buscar = opcoes.buscar ?? fetch;
    this.guardar = opcoes.guardarToken ?? (async () => undefined);
    this.agora = opcoes.agora ?? (() => new Date());
    this.tokenCifrado = conexao.tokenCifrado;
    this.tokenExpiraEm = conexao.tokenExpiraEm;
  }

  private contexto(uso: "segredo" | "token") {
    return contextoOd(this.conexao, this.conexao.id, uso);
  }

  /** Uma chamada, com prazo, sem seguir redirecionamento e com teto de leitura. */
  private async chamar(chamada: Chamada): Promise<unknown> {
    const controle = new AbortController();
    const prazo = setTimeout(() => controle.abort(), PRAZO_CHAMADA_OD_MS);
    try {
      let resposta: Response;
      try {
        resposta = await this.buscar(chamada.url, {
          method: chamada.metodo,
          headers: { Accept: "application/json", ...chamada.cabecalhos },
          body: chamada.corpo,
          cache: "no-store",
          redirect: "manual",
          signal: controle.signal,
        });
      } catch {
        throw new ErroOd(
          "indisponivel",
          "O aplicativo não respondeu. O Tetteo tenta de novo sozinho.",
        );
      }
      if (!resposta.ok) {
        // O corpo do erro nunca é lido para dentro de mensagem alguma.
        void resposta.body?.cancel().catch(() => undefined);
        throw erroDoStatus(resposta, this.agora());
      }
      if (chamada.semResposta || [204, 205].includes(resposta.status)) {
        void resposta.body?.cancel().catch(() => undefined);
        return null;
      }
      return await lerLimitado(resposta);
    } finally {
      clearTimeout(prazo);
    }
  }

  /** Token de acesso, do cache cifrado ou novo. `renovar` ignora o cache. */
  async token(renovar = false): Promise<string> {
    const agora = this.agora().getTime();
    if (
      !renovar &&
      this.tokenCifrado &&
      this.tokenExpiraEm &&
      this.tokenExpiraEm.getTime() - FOLGA_TOKEN_OD_MS > agora
    ) {
      try {
        return decifrarOd(this.tokenCifrado, this.contexto("token"));
      } catch {
        // Cache ilegível (chave trocada): pede outro.
      }
    }
    const segredo = decifrarOd(
      this.conexao.clientSecretCifrado,
      this.contexto("segredo"),
    );
    const base = this.conexao.authBaseUrl || this.conexao.baseUrl;
    const lido = esquemaTokenOd.safeParse(
      await this.chamar({
        metodo: "POST",
        url: `${base}/oauth/token`,
        cabecalhos: { "Content-Type": "application/x-www-form-urlencoded" },
        corpo: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: this.conexao.clientId,
          client_secret: segredo,
        }).toString(),
      }),
    );
    if (!lido.success)
      throw new ErroOd(
        "contrato",
        "O aplicativo devolveu uma autorização fora do padrão.",
      );
    const validade = lido.data.expires_in ?? VALIDADE_PADRAO_TOKEN_OD_S;
    this.tokenCifrado = cifrarOd(
      lido.data.access_token,
      this.contexto("token"),
    );
    this.tokenExpiraEm = new Date(agora + validade * 1000);
    await this.guardar(this.tokenCifrado, this.tokenExpiraEm);
    return lido.data.access_token;
  }

  /** Chamada autenticada; um 401 renova o token e tenta uma única vez mais. */
  private async autenticada(
    metodo: "GET" | "POST",
    caminho: string,
    corpo?: unknown,
    semResposta = false,
  ): Promise<unknown> {
    const tentar = async (renovar: boolean) =>
      this.chamar({
        metodo,
        url: `${this.conexao.baseUrl}${caminho}`,
        cabecalhos: {
          Authorization: `Bearer ${await this.token(renovar)}`,
          ...(corpo === undefined
            ? {}
            : { "Content-Type": "application/json" }),
        },
        corpo: corpo === undefined ? undefined : JSON.stringify(corpo),
        semResposta,
      });
    try {
      return await tentar(false);
    } catch (erro) {
      if (!(erro instanceof ErroOd) || erro.codigo !== "reautenticar")
        throw erro;
      this.tokenCifrado = null;
      this.tokenExpiraEm = null;
      return tentar(true);
    }
  }

  private static id(orderId: string) {
    if (!idOd.safeParse(orderId).success)
      throw new ErroOd("contrato", "Identificador de pedido inválido.");
    return encodeURIComponent(orderId);
  }

  /** `GET /v1/orders/{orderId}` — o endereço sai sempre da conexão. */
  async pedido(orderId: string): Promise<PedidoOd> {
    const lido = esquemaPedidoOd.safeParse(
      await this.autenticada("GET", `/v1/orders/${ClienteOd.id(orderId)}`),
    );
    if (!lido.success || lido.data.id !== orderId)
      throw new ErroOd(
        "contrato",
        "O aplicativo devolveu um pedido fora do padrão.",
      );
    return lido.data;
  }

  /** Envia uma ação da caixa de saída. Corpo vazio não é enviado. */
  async acao(
    orderId: string,
    tipo: TipoDeAcaoOd,
    corpo: unknown,
  ): Promise<void> {
    const caminho = CAMINHOS[tipo];
    if (!caminho) throw new ErroOd("contrato", "Ação desconhecida.");
    const vazio =
      corpo == null ||
      (typeof corpo === "object" && Object.keys(corpo as object).length === 0);
    await this.autenticada(
      "POST",
      `/v1/orders/${ClienteOd.id(orderId)}/${caminho}`,
      vazio ? undefined : corpo,
      true,
    );
  }

  /** `GET /v1/events:polling`. 204 é lista vazia; evento malformado é pulado. */
  async polling(): Promise<EventoOd[]> {
    const lido = z
      .array(z.unknown())
      .max(2000)
      .safeParse((await this.autenticada("GET", "/v1/events:polling")) ?? []);
    if (!lido.success)
      throw new ErroOd(
        "contrato",
        "O aplicativo devolveu uma lista de eventos fora do padrão.",
      );
    return lido.data.flatMap((bruto) => {
      const evento = esquemaEventoOd.safeParse(bruto);
      return evento.success ? [evento.data] : [];
    });
  }

  /** `POST /v1/events/acknowledgment`. */
  async confirmarEventos(
    eventos: { id: string; orderId: string; eventType: string }[],
  ): Promise<void> {
    if (!eventos.length) return;
    await this.autenticada(
      "POST",
      "/v1/events/acknowledgment",
      eventos.map(({ id, orderId, eventType }) => ({ id, orderId, eventType })),
      true,
    );
  }
}

function erroDoStatus(resposta: Response, agora: Date): ErroOd {
  const status = resposta.status;
  if (status === 401)
    return new ErroOd(
      "reautenticar",
      "O aplicativo recusou as credenciais. Confira o client id e o client secret.",
    );
  if (status === 403)
    return new ErroOd(
      "permissao",
      "O aplicativo não autorizou esta operação para a loja.",
    );
  if (status === 422)
    return new ErroOd(
      "ja-feito",
      "O aplicativo já tinha registrado esta etapa.",
    );
  if (status === 429) {
    const aviso = resposta.headers.get("retry-after") ?? "";
    const segundos = /^\d{1,6}$/.test(aviso.trim())
      ? Number(aviso) * 1000
      : Date.parse(aviso) - agora.getTime();
    return new ErroOd(
      "limite",
      "O aplicativo pediu para o Tetteo esperar antes de chamar de novo.",
      Math.min(
        TETO_ESPERA_OD_MS,
        Math.max(1000, Number.isFinite(segundos) ? segundos : 60_000),
      ),
    );
  }
  if (status >= 500)
    return new ErroOd(
      "indisponivel",
      "O aplicativo está fora do ar. O Tetteo tenta de novo sozinho.",
    );
  // 3xx (redirecionamento não seguido) e os demais 4xx.
  return new ErroOd(
    "contrato",
    "O aplicativo recusou a chamada. Confira o endereço e a versão do padrão.",
  );
}

async function lerLimitado(resposta: Response): Promise<unknown> {
  const grande = () =>
    new ErroOd("contrato", "A resposta do aplicativo passou do limite.");
  if (Number(resposta.headers.get("content-length")) > LIMITE_RESPOSTA_OD) {
    void resposta.body?.cancel().catch(() => undefined);
    throw grande();
  }
  const leitor = resposta.body?.getReader();
  if (!leitor) return null;
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  try {
    for (;;) {
      const parte = await leitor.read();
      if (parte.done) break;
      tamanho += parte.value.byteLength;
      if (tamanho > LIMITE_RESPOSTA_OD) throw grande();
      partes.push(parte.value);
    }
  } catch (erro) {
    void leitor.cancel().catch(() => undefined);
    if (erro instanceof ErroOd) throw erro;
    throw new ErroOd(
      "indisponivel",
      "O aplicativo não terminou de responder. O Tetteo tenta de novo sozinho.",
    );
  }
  if (!tamanho) return null;
  try {
    return JSON.parse(Buffer.concat(partes).toString("utf8")) as unknown;
  } catch {
    throw new ErroOd("contrato", "A resposta do aplicativo não é JSON.");
  }
}
