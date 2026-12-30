import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FalhaDoMotor, type PedidoAoMotor } from "../../agente/tipos";
import {
  LIMITE_DA_CHAMADA_MS,
  lerFluxo,
  montarCorpo,
  motorChatgpt,
  type ClienteResponses,
  type CorpoResponses,
  type EventoDoFluxo,
} from "./motor";

const PROIBIDOS = [
  "background",
  "conversation",
  "max_output_tokens",
  "max_tool_calls",
  "metadata",
  "moderation",
  "multi_agent",
  "prompt",
  "prompt_cache_retention",
  "safety_identifier",
  "temperature",
  "top_logprobs",
  "top_p",
  "truncation",
  "user",
  "previous_response_id",
];

const pergunta = (texto: string): PedidoAoMotor => ({
  instrucoes: "Responda em português.",
  entrada: [{ tipo: "usuario", partes: [{ tipo: "texto", texto }] }],
  ferramentas: [],
});

async function* fluxo(...eventos: EventoDoFluxo[]) {
  for (const evento of eventos) yield evento;
}

const completo = (saida: Record<string, unknown>[] = []): EventoDoFluxo => ({
  type: "response.completed",
  response: {
    model: "modelo-x",
    output: saida,
    usage: { input_tokens: 12, output_tokens: 5 },
  },
});

const mensagem = (texto: string) => ({
  type: "message",
  content: [{ type: "output_text", text: texto }],
});

describe("o corpo da chamada", () => {
  it("só leva os campos aceitos, com store false e stream true", () => {
    const corpo = montarCorpo("modelo-x", pergunta("oi"));
    assert.deepEqual(Object.keys(corpo).sort(), [
      "input",
      "instructions",
      "model",
      "store",
      "stream",
    ]);
    assert.equal(corpo.store, false);
    assert.equal(corpo.stream, true);
    assert.equal(corpo.model, "modelo-x");
    assert.equal(corpo.instructions, "Responda em português.");
    for (const campo of PROIBIDOS) assert.ok(!(campo in corpo), campo);
    assert.deepEqual(corpo.input, [
      { role: "user", content: [{ type: "input_text", text: "oi" }] },
    ]);
  });

  it("nenhum item entra com papel system", () => {
    const corpo = montarCorpo("m", pergunta("oi"));
    assert.ok(!JSON.stringify(corpo.input).includes('"system"'));
  });

  it("a foto entra como imagem na mensagem do usuário", () => {
    const corpo = montarCorpo("m", {
      instrucoes: "i",
      entrada: [
        {
          tipo: "usuario",
          partes: [
            { tipo: "texto", texto: "o que é isto?" },
            { tipo: "imagem", mime: "image/jpeg", base64: "QUJD" },
          ],
        },
      ],
      ferramentas: [],
    });
    assert.deepEqual(corpo.input, [
      {
        role: "user",
        content: [
          { type: "input_text", text: "o que é isto?" },
          { type: "input_image", image_url: "data:image/jpeg;base64,QUJD" },
        ],
      },
    ]);
  });

  it("as ferramentas vão agrupadas no espaço 'tetteo'", () => {
    const corpo = montarCorpo("m", {
      ...pergunta("vendas?"),
      ferramentas: [
        {
          nome: "vendas_do_periodo",
          descricao: "Vendas de um período.",
          parametros: { type: "object", properties: {} },
        },
      ],
    });
    assert.deepEqual(corpo.tools, [
      {
        type: "namespace",
        name: "tetteo",
        description: "Consultas do Tetteo, o sistema de gestão do restaurante.",
        tools: [
          {
            type: "function",
            name: "vendas_do_periodo",
            description: "Vendas de um período.",
            parameters: { type: "object", properties: {} },
          },
        ],
      },
    ]);
  });

  it("devolve os itens do modelo como vieram e o resultado da ferramenta", () => {
    const item = {
      type: "function_call",
      call_id: "c1",
      name: "x",
      arguments: "{}",
    };
    const corpo = montarCorpo("m", {
      instrucoes: "i",
      entrada: [
        { tipo: "usuario", partes: [{ tipo: "texto", texto: "oi" }] },
        {
          tipo: "saida-do-modelo",
          itens: [{ type: "reasoning", id: "r1" }, item],
        },
        {
          tipo: "resultado-de-ferramenta",
          chamadaId: "c1",
          saida: '{"ok":true}',
        },
      ],
      ferramentas: [],
    });
    assert.deepEqual(corpo.input.slice(1), [
      { type: "reasoning", id: "r1" },
      item,
      { type: "function_call_output", call_id: "c1", output: '{"ok":true}' },
    ]);
  });
});

describe("a leitura do fluxo", () => {
  it("junta o texto, o modelo e o consumo do evento final", async () => {
    const r = await lerFluxo(
      fluxo(
        { type: "response.created" },
        { type: "response.output_text.delta" },
        completo([mensagem("Olá, "), mensagem("Pablo.")]),
      ),
    );
    assert.equal(r.texto, "Olá, Pablo.");
    assert.equal(r.modelo, "modelo-x");
    assert.deepEqual(r.consumo, { entrada: 12, saida: 5 });
    assert.deepEqual(r.chamadas, []);
    assert.equal(r.itensDeSaida.length, 2);
  });

  it("extrai os pedidos de ferramenta", async () => {
    const r = await lerFluxo(
      fluxo(
        completo([
          { type: "reasoning", id: "r1" },
          {
            type: "function_call",
            call_id: "call_1",
            name: "vendas_do_periodo",
            namespace: "tetteo",
            arguments: '{"de":"2026-12-01","ate":"2026-12-29"}',
          },
          {
            type: "function_call",
            call_id: "call_2",
            name: "movimento_de_hoje",
          },
        ]),
      ),
    );
    assert.deepEqual(r.chamadas, [
      {
        chamadaId: "call_1",
        nome: "vendas_do_periodo",
        espaco: "tetteo",
        argumentos: '{"de":"2026-12-01","ate":"2026-12-29"}',
      },
      {
        chamadaId: "call_2",
        nome: "movimento_de_hoje",
        espaco: null,
        argumentos: "{}",
      },
    ]);
    assert.equal(r.texto, "");
  });

  it("sem response.completed, a resposta não conta", async () => {
    await assert.rejects(
      lerFluxo(fluxo({ type: "response.output_text.delta" })),
      (e: unknown) =>
        e instanceof FalhaDoMotor && e.tipo === "resposta-incompleta",
    );
  });

  it("response.incomplete e response.failed viram falha", async () => {
    await assert.rejects(
      lerFluxo(fluxo({ type: "response.incomplete" })),
      (e: unknown) =>
        e instanceof FalhaDoMotor && e.tipo === "resposta-incompleta",
    );
    await assert.rejects(
      lerFluxo(
        fluxo({
          type: "response.failed",
          response: {
            error: { code: "subscription_sharing_usage_limit_exceeded" },
          },
        }),
      ),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "limite-do-plano",
    );
    await assert.rejects(
      lerFluxo(
        fluxo({
          type: "error",
          code: "subscription_sharing_usage_unavailable",
        }),
      ),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "indisponivel",
    );
  });
});

describe("o motor ChatGPT", () => {
  function cliente(
    responder: (corpo: CorpoResponses) => AsyncIterable<EventoDoFluxo>,
  ) {
    const pedidos: { token: string; corpo: CorpoResponses; timeout: number }[] =
      [];
    const criarCliente = (token: string): ClienteResponses => ({
      criar: async (corpo, opcoes) => {
        pedidos.push({ token, corpo, timeout: opcoes.timeout });
        return responder(corpo);
      },
    });
    return { criarCliente, pedidos };
  }

  it("usa o token de acesso, o modelo escolhido e o teto de tempo", async () => {
    const { criarCliente, pedidos } = cliente(() =>
      fluxo(completo([mensagem("ok")])),
    );
    const motor = motorChatgpt({
      modelo: "modelo-x",
      tokenDeAcesso: async () => "token-1",
      criarCliente,
    });
    const r = await motor.responder(pergunta("oi"));
    assert.equal(r.texto, "ok");
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].token, "token-1");
    assert.equal(pedidos[0].corpo.model, "modelo-x");
    assert.equal(pedidos[0].timeout, LIMITE_DA_CHAMADA_MS);
  });

  it("acesso recusado: força UMA renovação e tenta de novo", async () => {
    const forcados: boolean[] = [];
    let tentativa = 0;
    const criarCliente = (token: string): ClienteResponses => ({
      criar: async () => {
        tentativa++;
        if (tentativa === 1) throw { status: 401 };
        assert.equal(token, "token-novo");
        return fluxo(completo([mensagem("agora foi")]));
      },
    });
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async (opcoes) => {
        forcados.push(opcoes?.forcar === true);
        return opcoes?.forcar ? "token-novo" : "token-velho";
      },
      criarCliente,
    });
    assert.equal((await motor.responder(pergunta("oi"))).texto, "agora foi");
    assert.deepEqual(forcados, [false, true]);
  });

  it("recusado duas vezes: falha, sem terceira tentativa", async () => {
    let tentativas = 0;
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async () => "t",
      criarCliente: () => ({
        criar: async () => {
          tentativas++;
          throw { status: 401 };
        },
      }),
    });
    await assert.rejects(
      motor.responder(pergunta("oi")),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "acesso-recusado",
    );
    assert.equal(tentativas, 2);
  });

  it("limite do plano não é repetido nem trocado por outro caminho", async () => {
    let tentativas = 0;
    const motor = motorChatgpt({
      modelo: "m",
      tokenDeAcesso: async () => "t",
      criarCliente: () => ({
        criar: async () => {
          tentativas++;
          throw {
            status: 429,
            code: "subscription_sharing_usage_limit_exceeded",
          };
        },
      }),
    });
    await assert.rejects(
      motor.responder(pergunta("oi")),
      (e: unknown) => e instanceof FalhaDoMotor && e.tipo === "limite-do-plano",
    );
    assert.equal(tentativas, 1);
  });
});
