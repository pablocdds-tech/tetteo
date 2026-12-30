import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  INTERVALO_ENTRE_PARTES_MS,
  LIMITE_DA_PARTE,
  partesDaResposta,
  textoParaWhatsapp,
} from "./saida";

describe("o texto do Duke, do jeito do WhatsApp", () => {
  it("negrito de Markdown vira negrito do WhatsApp", () => {
    // A resposta real da prova do marco 2 veio assim.
    assert.equal(
      textoParaWhatsapp(
        "Ontem a loja vendeu **R$ 100,00**, com ticket médio de **R$ 50,00**.",
      ),
      "Ontem a loja vendeu *R$ 100,00*, com ticket médio de *R$ 50,00*.",
    );
    assert.equal(textoParaWhatsapp("__atenção__ aqui"), "*atenção* aqui");
  });

  it("o que já está no jeito do WhatsApp não muda", () => {
    for (const texto of [
      "Tudo certo por aqui.",
      "Vendeu *R$ 100,00* hoje.",
      "2 * 3 não é marcação",
      "- item um\n- item dois",
      "Linha um\n\nLinha dois",
    ]) {
      assert.equal(textoParaWhatsapp(texto), texto);
    }
  });

  it("título vira linha em negrito e lista com asterisco vira traço", () => {
    assert.equal(
      textoParaWhatsapp(
        "## Vendas de hoje\n\n* Balcão: R$ 10,00\n* Entrega: R$ 5,00",
      ),
      "*Vendas de hoje*\n\n- Balcão: R$ 10,00\n- Entrega: R$ 5,00",
    );
  });

  it("link de Markdown vira texto com o endereço; cerca de código some", () => {
    assert.equal(
      textoParaWhatsapp(
        "Veja em [uso do plano](https://chatgpt.com/settings/usage).",
      ),
      "Veja em uso do plano (https://chatgpt.com/settings/usage).",
    );
    assert.equal(textoParaWhatsapp("```\ntotal: 10\n```"), "total: 10");
  });

  it("arruma espaços no fim das linhas e linhas em branco demais", () => {
    assert.equal(
      textoParaWhatsapp("  Oi.  \r\n\r\n\r\n\r\nTudo bem?   \n"),
      "Oi.\n\nTudo bem?",
    );
  });
});

describe("a resposta comprida sai em partes", () => {
  it("o limite é 3.500 caracteres e o intervalo, 1 segundo", () => {
    assert.equal(LIMITE_DA_PARTE, 3_500);
    assert.equal(INTERVALO_ENTRE_PARTES_MS, 1_000);
  });

  it("resposta curta sai inteira; vazia não sai", () => {
    assert.deepEqual(partesDaResposta("Oi."), ["Oi."]);
    assert.deepEqual(partesDaResposta("x".repeat(3_500)), ["x".repeat(3_500)]);
    assert.deepEqual(partesDaResposta("   "), []);
  });

  it("corta entre parágrafos quando dá", () => {
    const a = "Primeiro parágrafo. ".repeat(3).trim();
    const b = "Segundo parágrafo. ".repeat(3).trim();
    assert.deepEqual(partesDaResposta(`${a}\n\n${b}`, 80), [a, b]);
  });

  it("sem parágrafo, corta entre linhas, depois entre frases, depois entre palavras", () => {
    assert.deepEqual(
      partesDaResposta(
        "linha um bem comprida aqui\nlinha dois bem comprida aqui",
        30,
      ),
      ["linha um bem comprida aqui", "linha dois bem comprida aqui"],
    );
    assert.deepEqual(
      partesDaResposta("Uma frase inteira aqui. Outra frase inteira aqui.", 30),
      ["Uma frase inteira aqui.", "Outra frase inteira aqui."],
    );
    assert.deepEqual(partesDaResposta("palavra ".repeat(6).trim(), 20), [
      "palavra palavra",
      "palavra palavra",
      "palavra palavra",
    ]);
  });

  it("nenhuma parte passa do limite e nada se perde", () => {
    const original = Array.from(
      { length: 400 },
      (_, i) => `Frase número ${i} da resposta do Duke.`,
    ).join(" ");
    const partes = partesDaResposta(original);
    assert.ok(partes.length > 1);
    for (const parte of partes) assert.ok(parte.length <= LIMITE_DA_PARTE);
    assert.equal(partes.join(" "), original);
  });

  it("palavra maior que o limite é cortada no limite, sem laço", () => {
    assert.deepEqual(partesDaResposta("x".repeat(25), 10), [
      "x".repeat(10),
      "x".repeat(10),
      "x".repeat(5),
    ]);
    assert.throws(() => partesDaResposta("oi", 0), /limite/);
  });
});
