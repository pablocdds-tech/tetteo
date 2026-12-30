import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";

import {
  campoUnidade,
  EntradaInvalida,
  ErroDeFerramenta,
  ferramenta,
} from "./ferramenta";

const eco = ferramenta({
  nome: "eco",
  descricao: "Devolve o texto recebido.",
  entrada: z
    .object({
      texto: z.string().min(1, "informe o texto"),
      vezes: z.number().int().min(1).max(3).optional(),
      unidade: campoUnidade,
    })
    .strict(),
  executar: async (contexto: { prefixo: string }, entrada) => ({
    texto: `${contexto.prefixo}${entrada.texto}`.repeat(entrada.vezes ?? 1),
    unidade: entrada.unidade ?? null,
  }),
});

describe("a definição de uma ferramenta", () => {
  it("deriva do Zod o esquema que o modelo enxerga, sem o $schema", () => {
    const parametros = eco.parametros as {
      type: string;
      properties: Record<string, { type?: string; description?: string }>;
      required: string[];
      additionalProperties: boolean;
    };
    assert.equal(parametros.type, "object");
    assert.deepEqual(Object.keys(parametros.properties), [
      "texto",
      "vezes",
      "unidade",
    ]);
    assert.equal(parametros.properties.texto.type, "string");
    assert.equal(parametros.properties.vezes.type, "integer");
    assert.match(
      parametros.properties.unidade.description ?? "",
      /Nome da unidade/,
    );
    // Só o que é obrigatório no Zod é obrigatório para o modelo.
    assert.deepEqual(parametros.required, ["texto"]);
    assert.equal(parametros.additionalProperties, false);
    assert.equal("$schema" in eco.parametros, false);
  });

  it("recusa nome fora do padrão e entrada que não é objeto", () => {
    for (const nome of ["Eco", "x", "com espaco", "1eco", "eco-traco"]) {
      assert.throws(
        () =>
          ferramenta({
            nome,
            descricao: "x",
            entrada: z.object({}).strict(),
            executar: async () => null,
          }),
        /nome de ferramenta inválido/,
      );
    }
    assert.throws(
      () =>
        ferramenta({
          nome: "so_texto",
          descricao: "x",
          entrada: z.string(),
          executar: async () => null,
        }),
      /precisa ser um objeto/,
    );
  });
});

describe("rodar uma ferramenta", () => {
  it("executa com a entrada já conferida e o contexto recebido", async () => {
    assert.deepEqual(
      await eco.rodar({ prefixo: ">" }, { texto: "a", vezes: 2 }),
      { texto: ">a>a", unidade: null },
    );
    // O Zod também arruma: o nome da unidade chega sem espaços nas pontas.
    assert.deepEqual(
      await eco.rodar({ prefixo: "" }, { texto: "a", unidade: "  Centro " }),
      { texto: "a", unidade: "Centro" },
    );
  });

  it("entrada inválida não executa e diz o campo e o motivo", async () => {
    let executou = false;
    const vigiada = ferramenta({
      nome: "vigiada",
      descricao: "x",
      entrada: z
        .object({ texto: z.string().min(1, "informe o texto") })
        .strict(),
      executar: async () => {
        executou = true;
        return null;
      },
    });
    for (const ruim of [
      {},
      { texto: "" },
      { texto: "a", extra: 1 },
      null,
      "a",
    ]) {
      await assert.rejects(vigiada.rodar({}, ruim), EntradaInvalida);
    }
    assert.equal(executou, false);

    await assert.rejects(vigiada.rodar({}, { texto: "" }), (erro) => {
      assert.ok(erro instanceof EntradaInvalida);
      assert.deepEqual(erro.problemas, ["texto: informe o texto"]);
      assert.equal(erro.message, "Entrada inválida: texto: informe o texto.");
      return true;
    });
  });

  it("a recusa da própria ferramenta sobe como veio", async () => {
    const recusa = ferramenta({
      nome: "recusa",
      descricao: "x",
      entrada: z.object({}).strict(),
      executar: async () => {
        throw new ErroDeFerramenta("Escolha uma unidade para continuar.");
      },
    });
    await assert.rejects(recusa.rodar({}, {}), (erro) => {
      assert.ok(erro instanceof ErroDeFerramenta);
      assert.equal(erro.name, "ErroDeFerramenta");
      assert.equal(erro.message, "Escolha uma unidade para continuar.");
      return true;
    });
  });
});
