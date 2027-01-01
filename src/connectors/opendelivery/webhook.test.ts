import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cardapioDeExemplo,
  dadosDeExemplo,
  MERCHANT_DE_EXEMPLO,
} from "./amostras";
import { montarMerchant } from "./merchant";
import type { EventoOd } from "./schemas";
import { assinaturaOd, hashOd } from "./seguranca";
import {
  receberEventoOdCom,
  responderMerchantOdCom,
  type PortasDoAvisoOd,
} from "./webhook";

const CONEXAO = "7b1e6a52-3c4d-4e5f-8a9b-0c1d2e3f4a5b";
const SEGREDO = "segredo-ficticio-do-aplicativo";
const APP = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const evento = {
  eventId: "a3c6b0d2-1e4f-4a7b-9c8d-0e1f2a3b4c5d",
  eventType: "CREATED",
  orderId: "3f1d5f0a-6d1c-4f57-9a57-6a1b8f0c2d11",
  orderURL: "https://aplicativo.example/v1/orders/3f1d5f0a",
  createdAt: "2026-12-31T21:00:00Z",
};

function portas(appId: string | null = null) {
  const gravados: EventoOd[] = [];
  let falhar = false;
  const p: PortasDoAvisoOd = {
    carregar: async (id) =>
      id === CONEXAO
        ? { merchantId: MERCHANT_DE_EXEMPLO, clientSecret: SEGREDO, appId }
        : null,
    gravar: async (_id, e) => {
      if (falhar) throw new Error("banco fora");
      gravados.push(e);
    },
  };
  return {
    p,
    gravados,
    falharGravacao: () => {
      falhar = true;
    },
  };
}
function aviso(
  corpo: string = JSON.stringify(evento),
  cabecalhos: Record<string, string | null> = {},
) {
  const headers = new Headers({
    "Content-Type": "application/json",
    "X-App-Id": APP,
    "X-App-MerchantId": MERCHANT_DE_EXEMPLO,
    "X-App-Signature": assinaturaOd(Buffer.from(corpo), SEGREDO),
  });
  for (const [nome, valor] of Object.entries(cabecalhos))
    if (valor === null) headers.delete(nome);
    else headers.set(nome, valor);
  return new Request(
    `https://tetteo.example.test/api/opendelivery/${CONEXAO}/v1/newEvent`,
    { method: "POST", headers, body: corpo },
  );
}

test("aviso assinado é gravado e respondido com 204; repetido também", async () => {
  const { p, gravados } = portas();
  const resposta = await receberEventoOdCom(aviso(), CONEXAO, p);
  assert.equal(resposta.status, 204);
  assert.equal(await resposta.text(), "");
  assert.equal((await receberEventoOdCom(aviso(), CONEXAO, p)).status, 204);
  assert.equal(gravados.length, 2);
  assert.equal(gravados[0].eventId, evento.eventId);
  // Assinatura em maiúsculas e JSON com espaços: vale o corpo como chegou.
  const espacado = JSON.stringify(evento, null, 2);
  const maiuscula = await receberEventoOdCom(
    aviso(espacado, {
      "X-App-Signature": assinaturaOd(
        Buffer.from(espacado),
        SEGREDO,
      ).toUpperCase(),
    }),
    CONEXAO,
    p,
  );
  assert.equal(maiuscula.status, 204);
});

test("aviso adulterado, de outra loja ou de conexão desconhecida recebe o mesmo 401", async () => {
  const { p, gravados } = portas();
  const original = JSON.stringify(evento);
  const adulterado = JSON.stringify({ ...evento, eventType: "CANCELLED" });
  const casos = [
    // Corpo trocado, assinatura do original.
    aviso(adulterado, {
      "X-App-Signature": assinaturaOd(Buffer.from(original), SEGREDO),
    }),
    aviso(original, {
      "X-App-Signature": assinaturaOd(Buffer.from(original), "outro-segredo"),
    }),
    aviso(original, { "X-App-Signature": null }),
    aviso(original, { "X-App-Signature": "nao-e-hexadecimal" }),
    aviso(original, { "X-App-MerchantId": "11222333000181-outra-loja" }),
    aviso(original, { "X-App-MerchantId": null }),
  ];
  const corpos = new Set<string>();
  for (const caso of casos) {
    const resposta = await receberEventoOdCom(caso, CONEXAO, p);
    assert.equal(resposta.status, 401);
    corpos.add(await resposta.text());
  }
  for (const id of ["9b1e6a52-3c4d-4e5f-8a9b-0c1d2e3f4a5b", "qualquer"]) {
    const resposta = await receberEventoOdCom(aviso(), id, p);
    assert.equal(resposta.status, 401);
    corpos.add(await resposta.text());
  }
  assert.equal(corpos.size, 1);
  assert.equal(gravados.length, 0);
});

test("X-App-Id só é exigido quando a conexão tem o aplicativo cadastrado", async () => {
  const livre = portas(null);
  assert.equal(
    (
      await receberEventoOdCom(
        aviso(undefined, { "X-App-Id": null }),
        CONEXAO,
        livre.p,
      )
    ).status,
    204,
  );
  const fixo = portas(APP);
  assert.equal(
    (await receberEventoOdCom(aviso(), CONEXAO, fixo.p)).status,
    204,
  );
  assert.equal(
    (
      await receberEventoOdCom(
        aviso(undefined, { "X-App-Id": APP.toUpperCase() }),
        CONEXAO,
        fixo.p,
      )
    ).status,
    204,
  );
  for (const outro of ["ffffffff-4e5f-4a6b-8c7d-9e0f1a2b3c4d", null])
    assert.equal(
      (
        await receberEventoOdCom(
          aviso(undefined, { "X-App-Id": outro }),
          CONEXAO,
          fixo.p,
        )
      ).status,
      401,
    );
  assert.equal(fixo.gravados.length, 2);
});

test("formato, tamanho e falha de gravação", async () => {
  const { p, gravados, falharGravacao } = portas();
  assert.equal(
    (
      await receberEventoOdCom(
        aviso(undefined, { "Content-Type": "text/plain" }),
        CONEXAO,
        p,
      )
    ).status,
    415,
  );
  const grande = JSON.stringify({ ...evento, enchimento: "x".repeat(17_000) });
  assert.equal(
    (await receberEventoOdCom(aviso(grande), CONEXAO, p)).status,
    413,
  );
  // Assinado, mas fora do padrão: 400, nada gravado.
  for (const ruim of [
    "isto não é json",
    JSON.stringify({ ...evento, orderId: "../x" }),
    JSON.stringify({ ...evento, createdAt: "ontem" }),
    JSON.stringify([evento]),
  ])
    assert.equal(
      (await receberEventoOdCom(aviso(ruim), CONEXAO, p)).status,
      400,
    );
  assert.equal(gravados.length, 0);
  falharGravacao();
  assert.equal((await receberEventoOdCom(aviso(), CONEXAO, p)).status, 503);
});

test("cardápio: chave de leitura, conexão desconhecida e dado faltando", async () => {
  const chave = "chave-de-leitura-ficticia-com-mais-de-32-caracteres";
  const escopo = {
    organizacaoId: "org-1",
    unidadeId: "uni-1",
    conexaoId: CONEXAO,
  };
  const carregar = async (id: string) =>
    id === CONEXAO ? { ...escopo, apiKeyHash: hashOd(chave) } : null;
  const pronto = async () =>
    montarMerchant({
      merchantId: MERCHANT_DE_EXEMPLO,
      documento: "11222333000181",
      dados: dadosDeExemplo,
      cardapio: cardapioDeExemplo(),
      urlDaFoto: (arquivo) => `https://tetteo.example.test/foto/${arquivo}`,
      agora: new Date("2026-12-31T12:00:00Z"),
    });
  const pedir = (valor: string | null, id = CONEXAO, montar = pronto) =>
    responderMerchantOdCom(
      new Request(
        `https://tetteo.example.test/api/opendelivery/${id}/v1/merchant`,
        {
          headers: valor === null ? {} : { "X-API-KEY": valor },
        },
      ),
      id,
      carregar,
      async (recebido) => {
        assert.deepEqual(recebido, escopo);
        return montar();
      },
    );
  const ok = await pedir(chave);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  assert.equal(((await ok.json()) as { id: string }).id, MERCHANT_DE_EXEMPLO);
  assert.equal((await pedir(null)).status, 401);
  assert.equal((await pedir(`${chave}x`)).status, 401);
  assert.equal((await pedir("curta")).status, 401);
  assert.equal(
    (await pedir(chave, "9b1e6a52-3c4d-4e5f-8a9b-0c1d2e3f4a5b")).status,
    404,
  );
  assert.equal((await pedir(chave, "qualquer")).status, 404);
  // Conexão removida fica sem chave: ninguém lê.
  const removida = await responderMerchantOdCom(
    new Request("https://tetteo.example.test/x", {
      headers: { "X-API-KEY": chave },
    }),
    CONEXAO,
    async () => ({ ...escopo, apiKeyHash: "" }),
    pronto,
  );
  assert.equal(removida.status, 404);
  const faltando = await pedir(chave, CONEXAO, async () => ({
    ok: false as const,
    faltas: ["O CNPJ da unidade precisa ter 14 números."],
  }));
  assert.equal(faltando.status, 503);
  const texto = await faltando.text();
  assert.ok(!texto.includes("CNPJ"));
  assert.ok(!texto.startsWith("{"));
  const quebrou = await pedir(chave, CONEXAO, async () => {
    throw new Error("banco fora");
  });
  assert.equal(quebrou.status, 503);
});
