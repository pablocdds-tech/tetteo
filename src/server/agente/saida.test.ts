import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  cabecalho,
  deslocarDia,
  diaDaSemana,
  diaDeBrasilia,
  dinheiro,
  horarioDeBrasilia,
  inicioDaSemana,
  rotuloDaUnidade,
} from "./saida";

describe("o que toda ferramenta devolve", () => {
  it("dinheiro sai em centavos e em reais, com espaço comum", () => {
    assert.deepEqual(dinheiro(123456), {
      centavos: 123456,
      reais: "R$ 1.234,56",
    });
    assert.deepEqual(dinheiro(0), { centavos: 0, reais: "R$ 0,00" });
    assert.deepEqual(dinheiro(-1000), { centavos: -1000, reais: "-R$ 10,00" });
    assert.equal(dinheiro(5).reais.includes("\u00a0"), false);
  });

  it("dia e horário saem no horário de Brasília", () => {
    // 01:30 UTC do dia 31 ainda é 22:30 do dia 30 em Brasília.
    const instante = new Date("2026-12-31T01:30:00Z");
    assert.equal(diaDeBrasilia(instante), "2026-12-30");
    assert.equal(horarioDeBrasilia(instante), "2026-12-30 22:30");
    assert.equal(
      horarioDeBrasilia("2026-12-30T19:05:11.000Z"),
      "2026-12-30 16:05",
    );
  });

  it("o cabeçalho traz unidade, fonte e horário da leitura", () => {
    assert.deepEqual(
      cabecalho("Loja Centro", "Saipos", new Date("2026-12-30T19:05:11Z")),
      {
        unidade: "Loja Centro",
        fonte: "Saipos",
        lidoEm: "2026-12-30 16:05",
        fuso: "horário de Brasília",
      },
    );
  });

  it("sem unidade, o rótulo diz que é a rede inteira e quais unidades", () => {
    const centro = { nome: "Loja Centro" };
    const sul = { nome: "Loja Sul" };
    assert.equal(
      rotuloDaUnidade({ unidadeAtiva: sul, unidadesVisiveis: [centro, sul] }),
      "Loja Sul",
    );
    assert.equal(
      rotuloDaUnidade({ unidadeAtiva: null, unidadesVisiveis: [centro, sul] }),
      "Rede inteira (2 unidades: Loja Centro, Loja Sul)",
    );
    assert.equal(
      rotuloDaUnidade({ unidadeAtiva: null, unidadesVisiveis: [centro] }),
      "Rede inteira (1 unidade: Loja Centro)",
    );
  });
});

describe("as datas que o código calcula para o modelo", () => {
  it("desloca dias atravessando mês e ano", () => {
    assert.equal(deslocarDia("2026-12-30", -1), "2026-12-29");
    assert.equal(deslocarDia("2026-12-31", 1), "2027-01-01");
    assert.equal(deslocarDia("2026-03-01", -1), "2026-02-28");
    assert.equal(deslocarDia("2026-12-30", -7), "2026-12-23");
  });

  it("diz o dia da semana e acha a segunda-feira", () => {
    assert.equal(diaDaSemana("2026-12-30"), "quarta-feira");
    assert.equal(inicioDaSemana("2026-12-30"), "2026-12-28");
    // Segunda é o próprio dia; domingo volta seis dias.
    assert.equal(inicioDaSemana("2026-12-28"), "2026-12-28");
    assert.equal(inicioDaSemana("2027-01-03"), "2026-12-28");
  });
});
