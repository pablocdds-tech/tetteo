import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";

import { executarCiclo, tamanhoDaConversa } from "./ciclo";
import { ErroDeFerramenta, ferramenta, type Ferramenta } from "./ferramenta";
import {
  FalhaDoMotor,
  type ItemDeEntrada,
  type Motor,
  type PedidoAoMotor,
  type RespostaDoMotor,
} from "./tipos";

// ---------------------------------------------------------------------------
// O motor de mentira: segue um roteiro e guarda o que recebeu.
// ---------------------------------------------------------------------------

type Fala =
  | RespostaDoMotor
  | Error
  | ((pedido: PedidoAoMotor) => Promise<RespostaDoMotor>);

function motorDeMentira(roteiro: Fala[]) {
  const pedidos: PedidoAoMotor[] = [];
  const motor: Motor = {
    async responder(pedido) {
      pedidos.push(pedido);
      const fala = roteiro.shift();
      if (!fala) throw new Error("o roteiro do motor acabou");
      if (fala instanceof Error) throw fala;
      if (typeof fala === "function") return fala(pedido);
      return fala;
    },
  };
  return { motor, pedidos };
}

const responde = (texto: string): RespostaDoMotor => ({
  texto,
  chamadas: [],
  itensDeSaida: [
    { type: "message", content: [{ type: "output_text", text: texto }] },
  ],
  modelo: "modelo-de-teste",
  consumo: { entrada: 10, saida: 5 },
});

let sequencia = 0;
function pede(
  ...chamadas: { nome: string; argumentos: unknown; semId?: boolean }[]
): RespostaDoMotor {
  const lista = chamadas.map((c) => ({
    chamadaId: c.semId ? "" : `call_${++sequencia}`,
    nome: c.nome,
    espaco: "tetteo",
    argumentos:
      typeof c.argumentos === "string"
        ? c.argumentos
        : JSON.stringify(c.argumentos),
  }));
  return {
    texto: "",
    chamadas: lista,
    itensDeSaida: lista.map((c) => ({
      type: "function_call",
      call_id: c.chamadaId,
      name: c.nome,
      arguments: c.argumentos,
    })),
    modelo: "modelo-de-teste",
    consumo: { entrada: 20, saida: 8 },
  };
}

// ---------------------------------------------------------------------------
// As ferramentas de mentira.
// ---------------------------------------------------------------------------

type Contexto = { dono: string; executadas: string[] };

function bancada() {
  const contexto: Contexto = { dono: "dona", executadas: [] };
  const ferramentas: Ferramenta<Contexto>[] = [
    ferramenta({
      nome: "soma",
      descricao: "Soma dois números.",
      entrada: z.object({ a: z.number(), b: z.number() }).strict(),
      executar: async (c: Contexto, e) => {
        c.executadas.push(`soma:${c.dono}`);
        return { total: e.a + e.b };
      },
    }),
    ferramenta({
      nome: "quebra",
      descricao: "Falha por dentro.",
      entrada: z.object({}).strict(),
      executar: async (c: Contexto) => {
        c.executadas.push("quebra");
        throw new TypeError("senha do banco: hunter2");
      },
    }),
    ferramenta({
      nome: "recusa",
      descricao: "Recusa com mensagem segura.",
      entrada: z.object({}).strict(),
      executar: async (c: Contexto) => {
        c.executadas.push("recusa");
        throw new ErroDeFerramenta("Escolha uma unidade para continuar.");
      },
    }),
    ferramenta({
      nome: "grande",
      descricao: "Devolve um texto do tamanho pedido.",
      entrada: z.object({ tamanho: z.number().int() }).strict(),
      executar: async (c: Contexto, e) => {
        c.executadas.push("grande");
        return { texto: "x".repeat(e.tamanho) };
      },
    }),
  ];
  return { contexto, ferramentas };
}

const pergunta = (texto = "quanto é 2 + 3?"): ItemDeEntrada[] => [
  { tipo: "usuario", partes: [{ tipo: "texto", texto }] },
];

const resultados = (itens: ItemDeEntrada[]) =>
  itens.flatMap((item) =>
    item.tipo === "resultado-de-ferramenta" ? [JSON.parse(item.saida)] : [],
  );

// ---------------------------------------------------------------------------

describe("o ciclo: da pergunta à resposta", () => {
  it("resposta direta: uma chamada ao motor, nenhuma ferramenta", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor, pedidos } = motorDeMentira([responde("Cinco.")]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "Você é o Duke.",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, { tipo: "resposta", texto: "Cinco." });
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].instrucoes, "Você é o Duke.");
    assert.deepEqual(pedidos[0].entrada, pergunta());
    assert.deepEqual(
      pedidos[0].ferramentas.map((f) => f.nome),
      ["soma", "quebra", "recusa", "grande"],
    );
    assert.ok(pedidos[0].sinal instanceof AbortSignal);
    assert.deepEqual(contexto.executadas, []);
    assert.deepEqual(
      r.passos.map((p) => p.tipo),
      ["modelo"],
    );
    assert.equal(r.acrescimos.length, 1);
    assert.equal(r.acrescimos[0].tipo, "saida-do-modelo");
  });

  it("uma rodada: o resultado volta ao modelo com o identificador da chamada", async () => {
    const { contexto, ferramentas } = bancada();
    const pedido = pede({ nome: "soma", argumentos: { a: 2, b: 3 } });
    const { motor, pedidos } = motorDeMentira([pedido, responde("Deu 5.")]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, { tipo: "resposta", texto: "Deu 5." });
    assert.deepEqual(contexto.executadas, ["soma:dona"]);
    // A segunda chamada leva a conversa inteira: o que o modelo devolveu,
    // exatamente como veio, e o resultado da ferramenta.
    assert.deepEqual(pedidos[1].entrada, [
      ...pergunta(),
      { tipo: "saida-do-modelo", itens: pedido.itensDeSaida },
      {
        tipo: "resultado-de-ferramenta",
        chamadaId: pedido.chamadas[0].chamadaId,
        saida: '{"total":5}',
      },
    ]);
    // A primeira chamada não foi alterada depois.
    assert.deepEqual(pedidos[0].entrada, pergunta());
    assert.deepEqual(
      r.acrescimos.map((a) => a.tipo),
      ["saida-do-modelo", "resultado-de-ferramenta", "saida-do-modelo"],
    );
    assert.deepEqual(
      r.passos.map((p) =>
        p.tipo === "ferramenta" ? `${p.nome}:${p.ok}` : p.tipo,
      ),
      ["modelo", "soma:true", "modelo"],
    );
    const modelo = r.passos[0];
    assert.ok(modelo.tipo === "modelo");
    assert.deepEqual(
      [modelo.modelo, modelo.entrada, modelo.saida, modelo.chamadas],
      ["modelo-de-teste", 20, 8, 1],
    );
  });

  it("várias rodadas e duas chamadas na mesma rodada, na ordem pedida", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor, pedidos } = motorDeMentira([
      pede(
        { nome: "soma", argumentos: { a: 1, b: 1 } },
        { nome: "soma", argumentos: { a: 2, b: 2 } },
      ),
      pede({ nome: "soma", argumentos: { a: 3, b: 3 } }),
      responde("2, 4 e 6."),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, { tipo: "resposta", texto: "2, 4 e 6." });
    assert.equal(pedidos.length, 3);
    assert.deepEqual(resultados(r.acrescimos), [
      { total: 2 },
      { total: 4 },
      { total: 6 },
    ]);
  });
});

describe("o ciclo: a conferência de cada pedido", () => {
  it("entrada inválida volta como erro e a ferramenta não roda", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      pede(
        { nome: "soma", argumentos: { a: "dois", b: 3 } },
        { nome: "soma", argumentos: "{isto não é json" },
        { nome: "soma", argumentos: { a: 1, b: 2, c: 3 } },
      ),
      responde("Não consegui somar."),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.equal(r.desfecho.tipo, "resposta");
    assert.deepEqual(contexto.executadas, []);
    const [tipoErrado, naoJson, chaveAMais] = resultados(r.acrescimos);
    assert.match(tipoErrado.erro, /^Entrada inválida: a: /);
    assert.equal(naoJson.erro, "Entrada inválida: os argumentos não são JSON.");
    assert.match(chaveAMais.erro, /^Entrada inválida: /);
  });

  it("ferramenta desconhecida volta como erro e nada é executado", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      pede({ nome: "apagar_tudo", argumentos: {} }),
      responde("Não tenho essa consulta."),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(contexto.executadas, []);
    assert.deepEqual(resultados(r.acrescimos), [
      {
        erro: "Ferramenta desconhecida: apagar_tudo. Use só as ferramentas oferecidas.",
      },
    ]);
    assert.equal(r.desfecho.tipo, "resposta");
  });

  it("ferramenta que falha: o modelo recebe mensagem segura e o processo segue", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      pede(
        { nome: "quebra", argumentos: {} },
        { nome: "recusa", argumentos: {} },
      ),
      responde("Tive um problema na consulta."),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.equal(r.desfecho.tipo, "resposta");
    assert.deepEqual(contexto.executadas, ["quebra", "recusa"]);
    assert.deepEqual(resultados(r.acrescimos), [
      { erro: "A consulta falhou. Tente de novo em instantes." },
      // A recusa da própria ferramenta é segura por contrato: passa inteira.
      { erro: "Escolha uma unidade para continuar." },
    ]);
    // O detalhe interno não entra na conversa nem no registro: só o nome.
    assert.equal(JSON.stringify(r).includes("hunter2"), false);
    const quebra = r.passos[1];
    assert.ok(quebra.tipo === "ferramenta");
    assert.deepEqual([quebra.ok, quebra.erroInterno], [false, "TypeError"]);
  });

  it("resultado grande demais vira erro pedindo um intervalo menor", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      pede({ nome: "grande", argumentos: { tamanho: 200 } }),
      responde("Peça um período menor."),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
      limites: { resultado: 100 },
    });

    const [erro] = resultados(r.acrescimos);
    assert.match(erro.erro, /grande demais \(\d+ caracteres; o limite é 100\)/);
    assert.match(erro.erro, /Peça um intervalo menor\.$/);
    assert.equal(JSON.stringify(r.acrescimos).includes("xxxxxxxxxx"), false);
  });
});

describe("o ciclo: os limites por mensagem", () => {
  it("para na rodada além do limite e diz que foi o limite de rodadas", async () => {
    const { contexto, ferramentas } = bancada();
    const umaSoma = () => pede({ nome: "soma", argumentos: { a: 1, b: 1 } });
    const { motor, pedidos } = motorDeMentira([
      umaSoma(),
      umaSoma(),
      umaSoma(),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
      limites: { rodadas: 2 },
    });

    assert.deepEqual(r.desfecho, { tipo: "limite", limite: "rodadas" });
    assert.equal(pedidos.length, 3);
    // Duas rodadas rodaram; o terceiro pedido de ferramenta não foi atendido.
    assert.equal(contexto.executadas.length, 2);
  });

  it("o padrão é 6 rodadas, 120 segundos, 16.000 e 120.000 caracteres", async () => {
    const { LIMITES_DO_CICLO } = await import("./ciclo");
    assert.deepEqual(LIMITES_DO_CICLO, {
      rodadas: 6,
      tempoMs: 120_000,
      resultado: 16_000,
      conversa: 120_000,
    });
  });

  it("para quando o tempo acaba entre os passos", async () => {
    const { contexto } = bancada();
    let relogio = 0;
    const lenta = ferramenta({
      nome: "lenta",
      descricao: "Demora.",
      entrada: z.object({}).strict(),
      executar: async () => {
        relogio += 130_000;
        return { ok: true };
      },
    });
    const { motor, pedidos } = motorDeMentira([
      pede({ nome: "lenta", argumentos: {} }),
      responde("não chega aqui"),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas: [lenta],
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
      agora: () => relogio,
    });

    assert.deepEqual(r.desfecho, { tipo: "limite", limite: "tempo" });
    assert.equal(pedidos.length, 1);
    assert.equal(r.duracaoMs, 130_000);
  });

  it("o prazo corta a chamada ao motor que estiver em curso", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      (pedido) =>
        new Promise((_, rejeitar) => {
          pedido.sinal?.addEventListener("abort", () =>
            rejeitar(new FalhaDoMotor("resposta-incompleta", "interrompida")),
          );
        }),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
      limites: { tempoMs: 30 },
    });

    assert.deepEqual(r.desfecho, { tipo: "limite", limite: "tempo" });
  });

  it("conversa grande demais encerra antes de chamar o motor", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor, pedidos } = motorDeMentira([responde("não chega aqui")]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta("a".repeat(101)),
      limites: { conversa: 100 },
    });

    assert.deepEqual(r.desfecho, { tipo: "conversa-grande" });
    assert.equal(pedidos.length, 0);
  });

  it("conversa que estoura no meio do ciclo também encerra", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor, pedidos } = motorDeMentira([
      pede({ nome: "grande", argumentos: { tamanho: 400 } }),
      responde("não chega aqui"),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
      limites: { conversa: 300 },
    });

    assert.deepEqual(r.desfecho, { tipo: "conversa-grande" });
    assert.equal(pedidos.length, 1);
  });

  it("o tamanho da conversa conta texto, saídas e resultados; imagem não", () => {
    assert.equal(
      tamanhoDaConversa([
        {
          tipo: "usuario",
          partes: [
            { tipo: "texto", texto: "abcde" },
            { tipo: "imagem", mime: "image/png", base64: "x".repeat(9_999) },
          ],
        },
        { tipo: "saida-do-modelo", itens: [{ a: 1 }] },
        { tipo: "resultado-de-ferramenta", chamadaId: "c", saida: "1234567" },
      ]),
      5 + '[{"a":1}]'.length + 7,
    );
  });
});

describe("o ciclo: quando o motor não responde", () => {
  it("falha do motor vira desfecho com o tipo, sem exceção", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      new FalhaDoMotor("limite-do-plano", "429"),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, {
      tipo: "falha",
      falha: "limite-do-plano",
      detalhe: "429",
    });
    assert.deepEqual(r.acrescimos, []);
  });

  it("erro fora do contrato do motor sobe como interrompido, com a causa", async () => {
    const { contexto, ferramentas } = bancada();
    const causa = new Error("precisa entrar de novo");
    const { motor } = motorDeMentira([
      pede({ nome: "soma", argumentos: { a: 1, b: 1 } }),
      causa,
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, { tipo: "interrompido", causa });
    // O que já tinha acontecido continua no registro.
    assert.deepEqual(
      r.passos.map((p) => p.tipo),
      ["modelo", "ferramenta"],
    );
  });

  it("resposta sem texto e sem pedido de ferramenta é resposta incompleta", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([responde("   ")]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, {
      tipo: "falha",
      falha: "resposta-incompleta",
      detalhe: "sem_texto",
    });
  });

  it("pedido de ferramenta sem identificador é defeito, e nada roda", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([
      pede({ nome: "soma", argumentos: { a: 1, b: 1 }, semId: true }),
    ]);

    const r = await executarCiclo({
      motor,
      ferramentas,
      contexto,
      instrucoes: "i",
      entrada: pergunta(),
    });

    assert.deepEqual(r.desfecho, {
      tipo: "falha",
      falha: "defeito",
      detalhe: "chamada_sem_id",
    });
    assert.deepEqual(contexto.executadas, []);
  });

  it("duas ferramentas com o mesmo nome são recusadas na montagem", async () => {
    const { contexto, ferramentas } = bancada();
    const { motor } = motorDeMentira([]);
    await assert.rejects(
      executarCiclo({
        motor,
        ferramentas: [...ferramentas, ferramentas[0]],
        contexto,
        instrucoes: "i",
        entrada: pergunta(),
      }),
      /mesmo nome/,
    );
  });
});
