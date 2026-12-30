import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { TipoDeFalha } from "@/server/agente/tipos";

import { AVISOS, textoDoDesfecho } from "./avisos";

class ErroComNome extends Error {
  constructor(nome: string) {
    super("detalhe interno que não pode chegar ao dono");
    this.name = nome;
  }
}

describe("o que o dono lê no fim de um ciclo", () => {
  it("a resposta do modelo passa como veio", () => {
    assert.equal(
      textoDoDesfecho({ tipo: "resposta", texto: "Vendeu R$ 180,00." }),
      "Vendeu R$ 180,00.",
    );
  });

  it("os limites dizem qual foi atingido, com os números do ciclo", () => {
    assert.equal(
      textoDoDesfecho({ tipo: "limite", limite: "rodadas" }),
      "Parei: precisei de mais de 6 consultas para responder. Pergunte de um jeito mais direto.",
    );
    assert.equal(
      textoDoDesfecho({ tipo: "limite", limite: "tempo" }),
      "Parei: a resposta passou de 2 minutos. Tente de novo ou pergunte algo mais simples.",
    );
    assert.equal(
      textoDoDesfecho({ tipo: "conversa-grande" }),
      AVISOS.conversaGrande,
    );
  });

  it("cada falha do motor tem o aviso da tabela do desenho", () => {
    const esperado: Record<TipoDeFalha, string> = {
      "limite-do-plano":
        "Limite de uso do seu plano atingido. Veja em https://chatgpt.com/settings/usage",
      indisponivel: "A OpenAI não respondeu agora. Tente de novo em instantes.",
      "nao-elegivel":
        "A OpenAI recusou este acesso para a sua conta (política ou região).",
      "capacidade-nao-suportada": "Tive um problema interno.",
      "acesso-recusado":
        "Minha conexão com o ChatGPT caiu. É preciso entrar de novo no Tetteo.",
      "resposta-incompleta":
        "Não consegui terminar a resposta. Pergunte de novo.",
      defeito: "Tive um problema interno.",
    };
    for (const [falha, texto] of Object.entries(esperado)) {
      assert.equal(
        textoDoDesfecho({
          tipo: "falha",
          falha: falha as TipoDeFalha,
          detalhe: "codigo_interno",
        }),
        texto,
      );
    }
  });

  it("a queda da credencial é reconhecida pelo nome do erro", () => {
    for (const nome of ["ConexaoPrecisaEntrar", "SemConexao"]) {
      assert.equal(
        textoDoDesfecho({ tipo: "interrompido", causa: new ErroComNome(nome) }),
        AVISOS.conexaoCaiu,
      );
    }
    assert.equal(
      textoDoDesfecho({
        tipo: "interrompido",
        causa: new ErroComNome("OpenAiIndisponivel"),
      }),
      AVISOS.indisponivel,
    );
  });

  it("erro desconhecido vira problema interno, sem vazar o detalhe", () => {
    for (const causa of [new ErroComNome("TypeError"), "texto solto", null]) {
      const texto = textoDoDesfecho({ tipo: "interrompido", causa });
      assert.equal(texto, "Tive um problema interno.");
      assert.equal(texto.includes("detalhe interno"), false);
    }
  });

  it("nenhum aviso sugere outro caminho pago", () => {
    for (const texto of Object.values(AVISOS)) {
      assert.equal(/api paga|chave de api|outro modelo/i.test(texto), false);
    }
  });
});
