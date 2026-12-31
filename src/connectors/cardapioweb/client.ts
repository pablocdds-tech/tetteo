import type { z } from "zod";
import { ErroCw, type ConfigCw } from "./config";
import type { CorpoPedidoCw } from "./pedido-saida";
import {
  catalogoCw,
  contextoIdentidadeCw,
  detalhePedidoCw,
  entregadoresCw,
  historicoCw,
  lojaCw,
  metodosPagamentoCw,
  pedidoCriadoCw,
  pedidosCw,
  tokensCw,
} from "./schemas";
import type { AcaoCw } from "./status";

type Envio = {
  metodo?: "GET" | "POST" | "PUT" | "DELETE";
  formulario?: URLSearchParams;
  json?: unknown;
  /** Resposta sem corpo (204) é sucesso. */
  semCorpo?: boolean;
  tempoMs?: number;
};
/** Chamado antes de cada requisição para respeitar a cota do fornecedor. */
export type ControleDeCotaCw = (
  metodo: string,
  caminho: string,
) => Promise<void>;
/** Só texto curto de motivo; nunca o corpo inteiro do fornecedor. */
function motivos(corpo: unknown): string[] {
  if (!corpo || typeof corpo !== "object") return [];
  const o = corpo as Record<string, unknown>;
  const lista = Array.isArray(o.errors)
    ? o.errors
    : [o.message, o.details].filter(Boolean);
  return lista
    .filter((v): v is string => typeof v === "string")
    .slice(0, 20)
    .map((v) => v.slice(0, 300));
}

export function urlAutorizacaoCw(
  config: ConfigCw,
  state: string,
  challenge: string,
) {
  const url = new URL(config.autorizacao);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export class ClienteCw {
  constructor(
    private readonly config: Pick<ConfigCw, "ambiente" | "api"> &
      Partial<ConfigCw>,
    private readonly transporte: typeof fetch = fetch,
    private readonly autenticacao: "bearer" | "api-key" = "bearer",
    private readonly cota?: ControleDeCotaCw,
  ) {}

  private async request(
    caminho: string,
    token?: string,
    envio: Envio | URLSearchParams = {},
  ): Promise<unknown> {
    const opcoes: Envio =
      envio instanceof URLSearchParams ? { formulario: envio } : envio;
    const { formulario, json } = opcoes;
    const metodo = opcoes.metodo ?? (formulario ? "POST" : "GET");
    await this.cota?.(metodo, caminho);
    let response: Response;
    try {
      response = await this.transporte(new URL(caminho, this.config.api), {
        method: metodo,
        headers: {
          Accept: "application/json",
          ...(token
            ? this.autenticacao === "api-key"
              ? { "X-API-KEY": token }
              : { Authorization: `Bearer ${token}` }
            : {}),
          ...(formulario
            ? { "Content-Type": "application/x-www-form-urlencoded" }
            : {}),
          ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body:
          formulario ?? (json !== undefined ? JSON.stringify(json) : undefined),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(opcoes.tempoMs ?? 8000),
      });
    } catch {
      throw new ErroCw(
        "rede",
        "Cardápio Web não respondeu. Aguarde e tente novamente.",
      );
    }
    if (!response.ok) {
      // Só o código OAuth conhecido é interpretado; descrição e payload nunca saem em erros.
      const corpo = await lerLimitado(response, 4096).catch(() => null);
      if (
        corpo &&
        typeof corpo === "object" &&
        "error" in corpo &&
        corpo.error === "invalid_grant"
      )
        throw new ErroCw(
          "reconectar",
          "A autorização Cardápio Web expirou ou foi revogada. Conecte a loja novamente.",
        );
      if (response.status === 401)
        throw new ErroCw(
          "reconectar",
          "A conexão Cardápio Web não está autorizada. Conecte a loja novamente.",
        );
      if (response.status === 403)
        throw new ErroCw(
          "escopo",
          "O aplicativo Cardápio Web não tem a permissão necessária. Revise os escopos com o fornecedor.",
        );
      if (response.status === 429)
        throw new ErroCw(
          "limite",
          "Limite Cardápio Web atingido. Aguarde pelo menos um minuto.",
        );
      if (response.status === 404)
        throw new ErroCw(
          "nao_encontrado",
          "A Cardápio Web não encontrou esse registro nesta loja.",
        );
      if (response.status === 422)
        throw new ErroCw(
          "validacao",
          "A Cardápio Web recusou os dados enviados.",
          motivos(corpo),
        );
      if (response.status === 400 && metodo !== "GET")
        throw new ErroCw(
          "transicao",
          "A Cardápio Web não aceitou essa alteração no pedido.",
          motivos(corpo),
        );
      if (response.status >= 500)
        throw new ErroCw(
          "indisponivel",
          "A Cardápio Web está indisponível. Tente novamente mais tarde.",
        );
      throw new ErroCw(
        "fornecedor",
        "Cardápio Web não concluiu a consulta. Tente novamente mais tarde.",
      );
    }
    if (opcoes.semCorpo && response.status === 204) {
      await response.body?.cancel();
      return null;
    }
    if (caminho.endsWith("/revoke")) {
      await response.body?.cancel();
      return null;
    }
    return lerLimitado(
      response,
      caminho.endsWith("/catalog") ? 8_000_000 : 4_000_000,
    );
  }
  private async ler<T>(
    schema: z.ZodType<T>,
    caminho: string,
    token: string,
  ): Promise<T> {
    const result = schema.safeParse(await this.request(caminho, token));
    if (!result.success)
      throw new ErroCw(
        "contrato",
        "A resposta Cardápio Web não corresponde ao contrato esperado. Consulte o administrador.",
      );
    return result.data;
  }
  async token(dados: Record<string, string>) {
    if (!this.config.clientId || this.autenticacao !== "bearer")
      throw new ErroCw(
        "configuracao",
        "O aplicativo OAuth não foi configurado.",
      );
    const result = tokensCw.safeParse(
      await this.request(
        "/api/partner/oauth/token",
        undefined,
        new URLSearchParams({ ...dados, client_id: this.config.clientId }),
      ),
    );
    if (!result.success)
      throw new ErroCw(
        "contrato",
        "A resposta de autorização Cardápio Web é inválida. Reinicie a conexão.",
      );
    return result.data;
  }
  revogar(token: string) {
    if (!this.config.clientId || this.autenticacao !== "bearer")
      throw new ErroCw(
        "configuracao",
        "O aplicativo OAuth não foi configurado.",
      );
    return this.request(
      "/api/partner/oauth/revoke",
      undefined,
      new URLSearchParams({ client_id: this.config.clientId, token }),
    );
  }
  loja(token: string) {
    return this.ler(lojaCw, "/api/partner/v1/merchant", token);
  }
  pedidos(token: string, desde?: Date) {
    const query = desde
      ? `?updated_since=${encodeURIComponent(desde.toISOString())}`
      : "";
    return this.ler(pedidosCw, `/api/partner/v1/orders${query}`, token);
  }
  pedido(token: string, id: number) {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw new ErroCw("contrato", "Pedido inválido.");
    return this.ler(detalhePedidoCw, `/api/partner/v1/orders/${id}`, token);
  }
  catalogo(token: string) {
    return this.ler(catalogoCw, "/api/partner/v1/catalog", token);
  }
  private async validar<T>(schema: z.ZodType<T>, valor: unknown): Promise<T> {
    const result = schema.safeParse(valor);
    if (!result.success)
      throw new ErroCw(
        "contrato",
        "A resposta Cardápio Web não corresponde ao contrato esperado. Consulte o administrador.",
      );
    return result.data;
  }
  metodosPagamento(token: string) {
    return this.ler(
      metodosPagamentoCw,
      "/api/partner/v1/merchant/payment_methods",
      token,
    );
  }
  /** Exige OAuth com o escopo `drivers`. */
  entregadores(token: string, pagina = 1) {
    return this.ler(
      entregadoresCw,
      `/api/partner/v1/drivers?page=${pagina}&per_page=100`,
      token,
    );
  }
  /** Exige OAuth com o escopo `auth`. */
  contexto(token: string) {
    return this.ler(
      contextoIdentidadeCw,
      "/api/partner/v1/identity/context",
      token,
    );
  }
  /** Concluídos e cancelados criados no período (até 6 meses por consulta). */
  historico(token: string, inicio: Date, fim: Date, pagina: number) {
    const query = new URLSearchParams({
      start_date: inicio.toISOString(),
      end_date: fim.toISOString(),
      page: String(pagina),
      per_page: "100",
    });
    return this.ler(
      historicoCw,
      `/api/partner/v1/orders/history?${query}`,
      token,
    );
  }
  /** Não repita às cegas: em falha de rede o resultado é desconhecido. */
  async criarPedido(token: string, corpo: CorpoPedidoCw) {
    return this.validar(
      pedidoCriadoCw,
      await this.request("/api/partner/v1/orders", token, {
        metodo: "POST",
        json: corpo,
        tempoMs: 15_000,
      }),
    );
  }
  async acao(token: string, id: number, acao: AcaoCw, motivo?: string) {
    if (!Number.isSafeInteger(id) || id <= 0)
      throw new ErroCw("contrato", "Pedido inválido.");
    await this.request(`/api/partner/v1/orders/${id}/${acao}`, token, {
      metodo: "POST",
      semCorpo: true,
      ...(acao === "cancel" && motivo
        ? { json: { cancellation_reason: motivo.slice(0, 300) } }
        : {}),
    });
  }
  /** Exige OAuth com os escopos `orders` e `drivers`. */
  async associarEntregador(token: string, id: number, entregadorId: number) {
    await this.request(`/api/partner/v1/orders/${id}/driver`, token, {
      metodo: "PUT",
      json: { driver_id: entregadorId },
    });
  }
  async removerEntregador(token: string, id: number) {
    await this.request(`/api/partner/v1/orders/${id}/driver`, token, {
      metodo: "DELETE",
      semCorpo: true,
    });
  }
}

async function lerLimitado(
  response: Response,
  limite: number,
): Promise<unknown> {
  if (Number(response.headers.get("content-length")) > limite) {
    await response.body?.cancel();
    throw new ErroCw(
      "contrato",
      "A resposta Cardápio Web excedeu o limite de leitura.",
    );
  }
  const reader = response.body?.getReader();
  if (!reader)
    throw new ErroCw("contrato", "Cardápio Web devolveu uma resposta vazia.");
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  try {
    for (;;) {
      const parte = await reader.read();
      if (parte.done) break;
      tamanho += parte.value.byteLength;
      if (tamanho > limite) throw new Error();
      partes.push(parte.value);
    }
    return JSON.parse(Buffer.concat(partes).toString("utf8")) as unknown;
  } catch {
    await reader.cancel();
    throw new ErroCw(
      "contrato",
      "A resposta Cardápio Web é inválida ou excedeu o limite de leitura.",
    );
  }
}
