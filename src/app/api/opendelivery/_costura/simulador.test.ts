import assert from "node:assert/strict";
import { after, test } from "node:test";
import { MERCHANT_DE_EXEMPLO } from "@/connectors/opendelivery/amostras";
import { ClienteOd } from "@/connectors/opendelivery/client";
import { ErroOd } from "@/connectors/opendelivery/config";
import type { EventoOd } from "@/connectors/opendelivery/schemas";
import { cifrarOd, contextoOd } from "@/connectors/opendelivery/seguranca";
import { receberEventoOdCom } from "@/connectors/opendelivery/webhook";
import {
  iniciarSimuladorOd,
  type SimuladorOd,
} from "../../../../../tests/opendelivery/simulador";

/**
 * O simulador (teste local) conversa com o cliente e com a rota de avisos de
 * verdade, sem banco: prova que ele fala o mesmo contrato que o Tetteo.
 */
process.env.OPENDELIVERY_ENCRYPTION_KEY = "ab".repeat(32);

const abertos: SimuladorOd[] = [];
after(async () => {
  await Promise.all(abertos.map((s) => s.parar()));
});

async function cenario() {
  const simulador = await iniciarSimuladorOd({
    merchantId: MERCHANT_DE_EXEMPLO,
  });
  abertos.push(simulador);
  const escopo = { organizacaoId: "org-teste", unidadeId: "uni-teste" };
  const cliente = new ClienteOd({
    id: "conexao-teste",
    ...escopo,
    baseUrl: simulador.baseUrl,
    authBaseUrl: null,
    clientId: simulador.clientId,
    clientSecretCifrado: cifrarOd(
      simulador.clientSecret,
      contextoOd(escopo, "conexao-teste", "segredo"),
    ),
    tokenCifrado: null,
    tokenExpiraEm: null,
  });
  return { simulador, cliente, escopo };
}

test("simulador: token, detalhe do pedido e as ações, com as respostas forçadas", async () => {
  const { simulador, cliente } = await cenario();
  const pedido = simulador.criarPedido();
  const lido = await cliente.pedido(pedido.id);
  assert.equal(lido.id, pedido.id);
  assert.equal(lido.merchant.id, MERCHANT_DE_EXEMPLO);

  await cliente.acao(pedido.id, "CONFIRM", { orderExternalCode: "17" });
  // 401 uma vez: o cliente renova o token e a ação passa na segunda.
  simulador.responderUmaVez("readyForPickup", 401);
  await cliente.acao(pedido.id, "READY_FOR_PICKUP", {});
  simulador.responderUmaVez("dispatch", 422);
  await assert.rejects(
    cliente.acao(pedido.id, "DISPATCH", {}),
    (erro) => erro instanceof ErroOd && erro.codigo === "ja-feito",
  );
  simulador.responderUmaVez("delivered", 500);
  await assert.rejects(
    cliente.acao(pedido.id, "DELIVERED", {}),
    (erro) => erro instanceof ErroOd && erro.codigo === "indisponivel",
  );
  assert.deepEqual(simulador.acoes(pedido.id), ["confirm", "readyForPickup"]);
  const confirmacao = simulador
    .chamadas()
    .find((chamada) => chamada.acao === "confirm");
  assert.deepEqual(confirmacao?.corpo, { orderExternalCode: "17" });
  // Dois tokens pedidos (o segundo depois do 401) e nenhum segredo no registro.
  assert.equal(
    simulador.chamadas().filter((c) => c.caminho === "/oauth/token").length,
    2,
  );
  assert.ok(
    !JSON.stringify(simulador.chamadas()).includes(simulador.clientSecret),
  );
  await assert.rejects(
    cliente.pedido("pedido-que-nao-existe"),
    (erro) => erro instanceof ErroOd && erro.codigo === "contrato",
  );
});

test("simulador: credencial errada é recusada", async () => {
  const { simulador, escopo } = await cenario();
  const intruso = new ClienteOd({
    id: "conexao-teste",
    ...escopo,
    baseUrl: simulador.baseUrl,
    authBaseUrl: null,
    clientId: simulador.clientId,
    clientSecretCifrado: cifrarOd(
      "segredo-errado",
      contextoOd(escopo, "conexao-teste", "segredo"),
    ),
    tokenCifrado: null,
    tokenExpiraEm: null,
  });
  await assert.rejects(
    intruso.pedido(simulador.criarPedido().id),
    (erro) => erro instanceof ErroOd && erro.codigo === "reautenticar",
  );
});

test("simulador: consulta de eventos e confirmação", async () => {
  const { simulador, cliente } = await cenario();
  assert.deepEqual(await cliente.polling(), []);
  const pedido = simulador.criarPedido();
  const evento = simulador.evento("CREATED", pedido.id);
  simulador.enfileirar(evento);
  const lidos = await cliente.polling();
  assert.deepEqual(
    lidos.map((e) => e.eventId),
    [evento.eventId],
  );
  await cliente.confirmarEventos([
    { id: evento.eventId, orderId: pedido.id, eventType: "CREATED" },
  ]);
  assert.deepEqual(await cliente.polling(), []);
  assert.equal(simulador.confirmados().length, 1);
});

test("simulador: o aviso assinado passa pela rota; o adulterado não", async () => {
  const { simulador } = await cenario();
  const conexaoId = "0b54ae5e-6a1c-4f0e-9a3d-2f6c1d9e7b10";
  const gravados: EventoOd[] = [];
  const portas = {
    carregar: async () => ({
      merchantId: MERCHANT_DE_EXEMPLO,
      clientSecret: simulador.clientSecret,
      appId: simulador.appId,
    }),
    gravar: async (_conexao: string, evento: EventoOd) => {
      gravados.push(evento);
    },
  };
  const url = `https://tetteo.example.test/api/opendelivery/${conexaoId}/v1/newEvent`;
  const pedido = simulador.criarPedido();
  const evento = simulador.evento("CREATED", pedido.id);

  const aceito = await receberEventoOdCom(
    simulador.requisicaoDeAviso(url, evento),
    conexaoId,
    portas,
  );
  assert.equal(aceito.status, 204);
  assert.equal(gravados.length, 1);
  assert.equal(gravados[0].orderId, pedido.id);

  for (const requisicao of [
    simulador.requisicaoDeAviso(url, evento, {
      adulterar: (corpo) => corpo.replace("CREATED", "CANCELLED"),
    }),
    simulador.requisicaoDeAviso(url, evento, { segredo: "outro-segredo" }),
    simulador.requisicaoDeAviso(url, evento, {
      merchantId: "00000000000000-outra-loja-que-nao-e-esta-aqui-0000",
    }),
  ]) {
    const recusado = await receberEventoOdCom(requisicao, conexaoId, portas);
    assert.equal(recusado.status, 401);
  }
  assert.equal(gravados.length, 1);
});
