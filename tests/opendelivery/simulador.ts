import { randomUUID } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { pedidoDeExemplo } from "@/connectors/opendelivery/amostras";
import type { EventoOd, PedidoOd } from "@/connectors/opendelivery/schemas";
import { assinaturaOd } from "@/connectors/opendelivery/seguranca";

/**
 * TESTE LOCAL — UM APLICATIVO DE PEDIDOS DE MENTIRA.
 *
 * Faz o papel do "Ordering Application" do Open Delivery 1.7.1 para os testes:
 * entrega o token, o detalhe do pedido, recebe as ações do Tetteo e manda
 * avisos assinados. Escuta só em `127.0.0.1`, numa porta livre, e só existe
 * dentro de um teste. Todos os dados são fictícios: nenhuma loja, cliente ou
 * aplicativo de verdade aparece aqui, e nada sai para a internet.
 */

/** Os sete caminhos de ação do padrão, como o Tetteo os chama. */
export const ACOES_DO_SIMULADOR = [
  "confirm",
  "readyForPickup",
  "dispatch",
  "delivered",
  "requestCancellation",
  "acceptCancellation",
  "denyCancellation",
] as const;
export type AcaoDoSimulador = (typeof ACOES_DO_SIMULADOR)[number];

export type ChamadaAoSimulador = {
  metodo: string;
  caminho: string;
  /** Preenchidos quando a chamada é uma ação de pedido. */
  orderId?: string;
  acao?: AcaoDoSimulador;
  corpo: unknown;
  /** O que o simulador respondeu. */
  status: number;
};

export type OpcoesDoSimulador = {
  /** `merchantId` da loja no Tetteo: vai no cabeçalho dos avisos. */
  merchantId?: string;
  clientId?: string;
  clientSecret?: string;
  appId?: string;
};

const LIMITE_DO_CORPO = 1_000_000;

async function lerCorpo(pedido: IncomingMessage): Promise<string> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of pedido) {
    const bytes = Buffer.isBuffer(parte) ? parte : Buffer.from(String(parte));
    tamanho += bytes.length;
    if (tamanho > LIMITE_DO_CORPO) throw new Error("corpo grande demais");
    partes.push(bytes);
  }
  return Buffer.concat(partes).toString("utf8");
}

/** Sobe o aplicativo de mentira. Sempre chame `parar()` no fim do teste. */
export async function iniciarSimuladorOd(opcoes: OpcoesDoSimulador = {}) {
  const clientId = opcoes.clientId ?? "cliente-de-teste";
  const clientSecret =
    opcoes.clientSecret ?? `segredo-de-teste-${randomUUID()}`;
  const appId = opcoes.appId ?? randomUUID();
  let merchantId = opcoes.merchantId ?? "";

  const pedidos = new Map<string, PedidoOd>();
  const tokens = new Set<string>();
  const registro: ChamadaAoSimulador[] = [];
  /** Respostas forçadas, consumidas uma a uma, por ação. */
  const forcadas = new Map<AcaoDoSimulador, number[]>();
  let fila: EventoOd[] = [];
  const confirmados: unknown[] = [];

  function responder(
    resposta: ServerResponse,
    status: number,
    corpo?: unknown,
  ) {
    if (corpo === undefined) {
      resposta.writeHead(status).end();
      return;
    }
    resposta
      .writeHead(status, { "Content-Type": "application/json" })
      .end(JSON.stringify(corpo));
  }

  async function atender(pedido: IncomingMessage, resposta: ServerResponse) {
    const metodo = pedido.method ?? "GET";
    const { pathname } = new URL(pedido.url ?? "/", "http://127.0.0.1");
    const bruto = await lerCorpo(pedido);
    const anotar = (
      status: number,
      corpo: unknown,
      extra: Partial<ChamadaAoSimulador> = {},
    ) => {
      registro.push({ metodo, caminho: pathname, corpo, status, ...extra });
      return status;
    };

    if (metodo === "POST" && pathname === "/oauth/token") {
      const dados = new URLSearchParams(bruto);
      const aceito =
        dados.get("grant_type") === "client_credentials" &&
        dados.get("client_id") === clientId &&
        dados.get("client_secret") === clientSecret;
      // O segredo nunca entra no registro das chamadas.
      const status = anotar(aceito ? 200 : 401, {
        grant_type: dados.get("grant_type"),
        client_id: dados.get("client_id"),
      });
      if (!aceito)
        return responder(resposta, status, { title: "Unauthorized" });
      const token = `token-de-teste-${randomUUID()}`;
      tokens.add(token);
      return responder(resposta, status, {
        access_token: token,
        token_type: "bearer",
        expires_in: 3600,
      });
    }

    const corpo: unknown = bruto ? JSON.parse(bruto) : null;
    const portador = /^Bearer (.+)$/.exec(pedido.headers.authorization ?? "");
    if (!portador || !tokens.has(portador[1]))
      return responder(resposta, anotar(401, corpo), { title: "Unauthorized" });

    if (metodo === "GET" && pathname === "/v1/events:polling") {
      anotar(fila.length ? 200 : 204, null);
      return fila.length
        ? responder(resposta, 200, fila)
        : responder(resposta, 204);
    }
    if (metodo === "POST" && pathname === "/v1/events/acknowledgment") {
      const lidos = Array.isArray(corpo) ? corpo : [];
      confirmados.push(...lidos);
      const ids = new Set(
        lidos.map((e) => String((e as { id?: unknown } | null)?.id ?? "")),
      );
      fila = fila.filter((evento) => !ids.has(evento.eventId));
      return responder(resposta, anotar(202, corpo));
    }

    const [, orderId, acao] =
      /^\/v1\/orders\/([^/]+)(?:\/([A-Za-z]+))?$/.exec(pathname) ?? [];
    if (orderId && !acao && metodo === "GET") {
      const achado = pedidos.get(decodeURIComponent(orderId));
      return achado
        ? responder(resposta, anotar(200, null, { orderId }), achado)
        : responder(resposta, anotar(404, null, { orderId }), {
            title: "Not Found",
          });
    }
    if (
      orderId &&
      metodo === "POST" &&
      (ACOES_DO_SIMULADOR as readonly string[]).includes(acao ?? "")
    ) {
      const nome = acao as AcaoDoSimulador;
      const status = forcadas.get(nome)?.shift() ?? 202;
      anotar(status, corpo, {
        orderId: decodeURIComponent(orderId),
        acao: nome,
      });
      return status === 202
        ? responder(resposta, 202)
        : responder(resposta, status, { title: "Teste local" });
    }
    return responder(resposta, anotar(404, corpo), { title: "Not Found" });
  }

  const servidor = createServer((pedido, resposta) => {
    atender(pedido, resposta).catch(() => {
      if (!resposta.headersSent) resposta.writeHead(500);
      resposta.end();
    });
  });
  await new Promise<void>((pronto, falhou) => {
    servidor.once("error", falhou);
    // Porta 0: o sistema escolhe uma livre. Só o próprio computador alcança.
    servidor.listen(0, "127.0.0.1", pronto);
  });
  const { port } = servidor.address() as AddressInfo;

  /** Monta o aviso assinado, do jeito que o aplicativo mandaria. */
  function requisicaoDeAviso(
    urlDoWebhook: string,
    evento: EventoOd,
    troca: {
      /** Altera o corpo DEPOIS de assinar, para provar a recusa. */
      adulterar?: (corpo: string) => string;
      merchantId?: string;
      segredo?: string;
    } = {},
  ): Request {
    const corpo = JSON.stringify(evento);
    return new Request(urlDoWebhook, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-App-Id": appId,
        "X-App-MerchantId": troca.merchantId ?? merchantId,
        "X-App-Signature": assinaturaOd(
          Buffer.from(corpo, "utf8"),
          troca.segredo ?? clientSecret,
        ),
      },
      body: troca.adulterar ? troca.adulterar(corpo) : corpo,
    });
  }

  return {
    /** Endereço para cadastrar na conexão: `http://127.0.0.1:<porta>`. */
    baseUrl: `http://127.0.0.1:${port}`,
    clientId,
    clientSecret,
    appId,
    /** Informa a loja depois de criada no Tetteo. */
    definirLoja(id: string) {
      merchantId = id;
    },
    /** Cria um pedido fictício que o Tetteo poderá buscar pelo id. */
    criarPedido(mudancas: Partial<PedidoOd> = {}): PedidoOd {
      const pedido = pedidoDeExemplo({
        id: randomUUID(),
        displayId: `T${pedidos.size + 1}`,
        createdAt: new Date().toISOString(),
        preparationStartDateTime: new Date().toISOString(),
        ...(merchantId
          ? { merchant: { id: merchantId, name: "Loja de teste" } }
          : {}),
        ...mudancas,
      });
      pedidos.set(pedido.id, pedido);
      return pedido;
    },
    /** Um evento do padrão para um pedido. Cada chamada gera um `eventId` novo. */
    evento(eventType: string, orderId: string): EventoOd {
      return {
        eventId: randomUUID(),
        eventType,
        orderId,
        orderURL: `http://127.0.0.1:${port}/v1/orders/${orderId}`,
        createdAt: new Date().toISOString(),
        sourceAppId: appId,
      };
    },
    requisicaoDeAviso,
    /** Manda o aviso assinado para o endereço do Tetteo, pela rede local. */
    enviarAviso(urlDoWebhook: string, evento: EventoOd) {
      return fetch(requisicaoDeAviso(urlDoWebhook, evento));
    },
    /** Deixa um evento para o Tetteo buscar por `events:polling`. */
    enfileirar(evento: EventoOd) {
      fila.push(evento);
    },
    /** Na próxima chamada desta ação, responde com este status (uma vez). */
    responderUmaVez(acao: AcaoDoSimulador, status: 401 | 422 | 500) {
      forcadas.set(acao, [...(forcadas.get(acao) ?? []), status]);
    },
    /** Tudo o que o Tetteo chamou, em ordem. */
    chamadas(): ChamadaAoSimulador[] {
      return [...registro];
    },
    /** Só as ações aceitas (202), em ordem; de um pedido, se informado. */
    acoes(orderId?: string): AcaoDoSimulador[] {
      return registro.flatMap((c) =>
        c.acao && c.status === 202 && (!orderId || c.orderId === orderId)
          ? [c.acao]
          : [],
      );
    },
    /** Os eventos que o Tetteo confirmou ter lido na consulta. */
    confirmados(): unknown[] {
      return [...confirmados];
    },
    parar(): Promise<void> {
      return new Promise((pronto) => {
        servidor.close(() => pronto());
        servidor.closeAllConnections();
      });
    },
  };
}
export type SimuladorOd = Awaited<ReturnType<typeof iniciarSimuladorOd>>;
