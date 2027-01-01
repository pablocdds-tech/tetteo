import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidoDeExemplo } from "./amostras";
import { ClienteOd, type ConexaoDoClienteOd } from "./client";
import { ErroOd } from "./config";
import { cifrarOd, contextoOd, decifrarOd } from "./seguranca";

process.env.OPENDELIVERY_ENCRYPTION_KEY = "ef".repeat(32);
const SEGREDO = "segredo-ficticio-do-aplicativo";
const PEDIDO = "3f1d5f0a-6d1c-4f57-9a57-6a1b8f0c2d11";

type Chamada = {
  metodo: string;
  url: string;
  cabecalhos: Headers;
  corpo: string;
  redirect: RequestRedirect | undefined;
};
/** Um aplicativo falso e uma linha de conexão em memória. */
function cenario(
  responder: (chamada: Chamada, n: number) => Response | Promise<Response>,
  inicio: Partial<ConexaoDoClienteOd> = {},
) {
  const escopo = { organizacaoId: "org-1", unidadeId: "uni-1" };
  const linha: ConexaoDoClienteOd = {
    id: "conexao-1",
    ...escopo,
    baseUrl: "https://api.aplicativo.example/od",
    authBaseUrl: null,
    clientId: "cliente-ficticio",
    clientSecretCifrado: cifrarOd(
      SEGREDO,
      contextoOd(escopo, "conexao-1", "segredo"),
    ),
    tokenCifrado: null,
    tokenExpiraEm: null,
    ...inicio,
  };
  const chamadas: Chamada[] = [];
  let tokens = 0;
  let relogio = new Date("2026-12-31T21:00:00Z");
  const buscar = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const chamada: Chamada = {
      metodo: init?.method ?? "GET",
      url: String(input),
      cabecalhos: new Headers(init?.headers),
      corpo: typeof init?.body === "string" ? init.body : "",
      redirect: init?.redirect,
    };
    chamadas.push(chamada);
    if (
      chamada.url.endsWith("/oauth/token") &&
      !inicio.authBaseUrl?.includes("falha")
    )
      return Response.json({
        access_token: `token-${++tokens}`,
        token_type: "bearer",
        expires_in: 3600,
      });
    return responder(chamada, chamadas.length);
  }) as typeof fetch;
  const cliente = () =>
    new ClienteOd(linha, {
      buscar,
      agora: () => relogio,
      guardarToken: async (tokenCifrado, tokenExpiraEm) => {
        Object.assign(linha, { tokenCifrado, tokenExpiraEm });
      },
    });
  return {
    linha,
    chamadas,
    cliente,
    escopo,
    tokens: () => tokens,
    avancar: (ms: number) => {
      relogio = new Date(relogio.getTime() + ms);
    },
  };
}
const codigo = async (promessa: Promise<unknown>) => {
  try {
    await promessa;
  } catch (erro) {
    assert.ok(erro instanceof ErroOd, String(erro));
    return erro;
  }
  throw new Error("deveria ter falhado");
};

test("token: pedido no formato do padrão, guardado cifrado e reaproveitado", async () => {
  const c = cenario(() => Response.json(pedidoDeExemplo()));
  const pedido = await c.cliente().pedido(PEDIDO);
  assert.equal(pedido.displayId, "A123");
  const [token, detalhe] = c.chamadas;
  assert.equal(token.url, "https://api.aplicativo.example/od/oauth/token");
  assert.equal(token.metodo, "POST");
  assert.equal(
    token.cabecalhos.get("content-type"),
    "application/x-www-form-urlencoded",
  );
  assert.deepEqual(Object.fromEntries(new URLSearchParams(token.corpo)), {
    grant_type: "client_credentials",
    client_id: "cliente-ficticio",
    client_secret: SEGREDO,
  });
  assert.equal(
    detalhe.url,
    `https://api.aplicativo.example/od/v1/orders/${PEDIDO}`,
  );
  assert.equal(detalhe.cabecalhos.get("authorization"), "Bearer token-1");
  assert.ok(c.chamadas.every((x) => x.redirect === "manual"));

  // Guardado cifrado, com o vencimento informado pelo aplicativo.
  assert.ok(c.linha.tokenCifrado && !c.linha.tokenCifrado.includes("token-1"));
  assert.equal(
    decifrarOd(
      c.linha.tokenCifrado,
      contextoOd(c.escopo, "conexao-1", "token"),
    ),
    "token-1",
  );
  assert.equal(
    c.linha.tokenExpiraEm?.toISOString(),
    "2026-12-31T22:00:00.000Z",
  );

  // Outro cliente, da mesma linha, usa o token guardado até 60 s do fim.
  await c.cliente().pedido(PEDIDO);
  c.avancar(3_539_000);
  await c.cliente().pedido(PEDIDO);
  assert.equal(c.tokens(), 1);
  c.avancar(2_000);
  await c.cliente().pedido(PEDIDO);
  assert.equal(c.tokens(), 2);
  assert.equal(
    c.chamadas.at(-1)?.cabecalhos.get("authorization"),
    "Bearer token-2",
  );
});

test("token sem validade vale 300 s; endereço de autorização separado", async () => {
  const c = cenario(
    (chamada) =>
      chamada.url.endsWith("/oauth/token")
        ? Response.json({ access_token: "sem-validade" })
        : Response.json(pedidoDeExemplo()),
    { authBaseUrl: "https://falha-de-proposito.aplicativo.example" },
  );
  await c.cliente().pedido(PEDIDO);
  assert.equal(
    c.chamadas[0].url,
    "https://falha-de-proposito.aplicativo.example/oauth/token",
  );
  assert.equal(
    c.linha.tokenExpiraEm?.toISOString(),
    "2026-12-31T21:05:00.000Z",
  );
});

test("401 renova o token uma única vez", async () => {
  let recusas = 1;
  const c = cenario(() =>
    recusas-- > 0
      ? new Response("token vencido", { status: 401 })
      : Response.json(pedidoDeExemplo()),
  );
  await c.cliente().pedido(PEDIDO);
  assert.equal(c.tokens(), 2);
  assert.deepEqual(
    c.chamadas.map((x) => x.cabecalhos.get("authorization")),
    [null, "Bearer token-1", null, "Bearer token-2"],
  );
  const sempre = cenario(() => new Response(null, { status: 401 }));
  const erro = await codigo(sempre.cliente().pedido(PEDIDO));
  assert.equal(erro.codigo, "reautenticar");
  assert.equal(sempre.tokens(), 2);
  assert.equal(sempre.chamadas.length, 4);
});

test("classificação dos erros, sem corpo nem segredo na mensagem", async () => {
  const caso = async (resposta: () => Response | Promise<Response>) => {
    const c = cenario(resposta);
    const erro = await codigo(c.cliente().acao(PEDIDO, "CONFIRM", { a: 1 }));
    assert.ok(!erro.message.includes("VAZOU"));
    assert.ok(!erro.message.includes(SEGREDO));
    assert.ok(!erro.message.includes("token-"));
    return erro;
  };
  const corpo = JSON.stringify({ detalhe: "VAZOU" });
  assert.equal(
    (await caso(() => new Response(corpo, { status: 403 }))).codigo,
    "permissao",
  );
  assert.equal(
    (await caso(() => new Response(corpo, { status: 422 }))).codigo,
    "ja-feito",
  );
  assert.equal(
    (await caso(() => new Response(corpo, { status: 404 }))).codigo,
    "contrato",
  );
  assert.equal(
    (await caso(() => new Response(corpo, { status: 400 }))).codigo,
    "contrato",
  );
  assert.equal(
    (await caso(() => new Response(corpo, { status: 500 }))).codigo,
    "indisponivel",
  );
  assert.equal(
    (await caso(() => new Response(corpo, { status: 503 }))).codigo,
    "indisponivel",
  );
  assert.equal(
    (
      await caso(
        () =>
          new Response(null, {
            status: 302,
            headers: { Location: "https://outro.example/" },
          }),
      )
    ).codigo,
    "contrato",
  );
  assert.equal(
    (
      await caso(() => {
        throw new TypeError("fetch failed VAZOU");
      })
    ).codigo,
    "indisponivel",
  );
  const limite = await caso(
    () => new Response(corpo, { status: 429, headers: { "Retry-After": "7" } }),
  );
  assert.deepEqual([limite.codigo, limite.esperarMs], ["limite", 7000]);
  const teto = await caso(
    () =>
      new Response(null, { status: 429, headers: { "Retry-After": "99999" } }),
  );
  assert.equal(teto.esperarMs, 300_000);
  const semAviso = await caso(() => new Response(null, { status: 429 }));
  assert.equal(semAviso.esperarMs, 60_000);
});

test("respostas fora do padrão ou grandes demais viram erro de contrato", async () => {
  const pedido = (resposta: () => Response) =>
    codigo(cenario(resposta).cliente().pedido(PEDIDO));
  assert.equal((await pedido(() => new Response("<html>"))).codigo, "contrato");
  assert.equal(
    (await pedido(() => Response.json({ id: PEDIDO }))).codigo,
    "contrato",
  );
  // Pedido de outro id não é aceito no lugar do que foi pedido.
  assert.equal(
    (await pedido(() => Response.json(pedidoDeExemplo({ id: "outro-id" }))))
      .codigo,
    "contrato",
  );
  assert.equal(
    (await pedido(() => new Response("x".repeat(1_000_001)))).codigo,
    "contrato",
  );
  assert.equal(
    (
      await pedido(
        () => new Response("{}", { headers: { "Content-Length": "5000000" } }),
      )
    ).codigo,
    "contrato",
  );
  // Identificador com barra nunca chega a virar endereço.
  const c = cenario(() => Response.json({}));
  assert.equal(
    (await codigo(c.cliente().pedido("../admin"))).codigo,
    "contrato",
  );
  assert.equal(c.chamadas.length, 0);
});

test("ações, consulta de eventos e confirmação usam os caminhos do padrão", async () => {
  const c = cenario((chamada) => {
    if (chamada.url.endsWith("/v1/events:polling"))
      return Response.json([
        {
          eventId: "a3c6b0d2-1e4f-4a7b-9c8d-0e1f2a3b4c5d",
          eventType: "CREATED",
          orderId: PEDIDO,
          orderURL: "https://ignorado.example/x",
          createdAt: "2026-12-31T21:00:00Z",
        },
        { eventId: "malformado" },
      ]);
    // Resposta de ação sem JSON não é erro.
    return new Response("Accepted", { status: 202 });
  });
  const cliente = c.cliente();
  const corpos: Record<string, unknown> = {
    CONFIRM: { createdAt: "2026-12-31T21:01:00.000Z", orderExternalCode: "17" },
    REQUEST_CANCELLATION: {
      reason: "r",
      code: "SYSTEMIC_ISSUES",
      mode: "MANUAL",
    },
    DENY_CANCELLATION: { reason: "r", code: "DISH_ALREADY_DONE" },
  };
  const esperado = {
    CONFIRM: "confirm",
    READY_FOR_PICKUP: "readyForPickup",
    DISPATCH: "dispatch",
    DELIVERED: "delivered",
    REQUEST_CANCELLATION: "requestCancellation",
    ACCEPT_CANCELLATION: "acceptCancellation",
    DENY_CANCELLATION: "denyCancellation",
  } as const;
  for (const tipo of Object.keys(esperado) as (keyof typeof esperado)[]) {
    await cliente.acao(PEDIDO, tipo, corpos[tipo] ?? {});
    const chamada = c.chamadas.at(-1)!;
    assert.equal(chamada.metodo, "POST");
    assert.equal(
      chamada.url,
      `https://api.aplicativo.example/od/v1/orders/${PEDIDO}/${esperado[tipo]}`,
    );
    assert.equal(
      chamada.corpo,
      corpos[tipo] ? JSON.stringify(corpos[tipo]) : "",
    );
    assert.equal(
      chamada.cabecalhos.get("content-type"),
      corpos[tipo] ? "application/json" : null,
    );
  }
  const eventos = await cliente.polling();
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].orderId, PEDIDO);
  await cliente.confirmarEventos(
    eventos.map((e) => ({
      id: e.eventId,
      orderId: e.orderId,
      eventType: e.eventType,
    })),
  );
  const confirmacao = c.chamadas.at(-1)!;
  assert.equal(
    confirmacao.url,
    "https://api.aplicativo.example/od/v1/events/acknowledgment",
  );
  assert.deepEqual(JSON.parse(confirmacao.corpo), [
    {
      id: "a3c6b0d2-1e4f-4a7b-9c8d-0e1f2a3b4c5d",
      orderId: PEDIDO,
      eventType: "CREATED",
    },
  ]);
  const antes = c.chamadas.length;
  await cliente.confirmarEventos([]);
  assert.equal(c.chamadas.length, antes);
  const vazio = cenario(() => new Response(null, { status: 204 }));
  assert.deepEqual(await vazio.cliente().polling(), []);
});
