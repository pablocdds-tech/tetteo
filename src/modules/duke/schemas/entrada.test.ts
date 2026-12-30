import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ehAntiga,
  IDADE_MAXIMA_MS,
  LIMITE_DO_TEXTO,
  triar,
  type MensagemRecebida,
} from "./entrada";

const AGORA = new Date("2026-11-04T18:00:00Z");

const mensagem = (troca: Partial<MensagemRecebida> = {}): MensagemRecebida => ({
  instancia: "instancia-do-duke",
  idMensagem: "3EB0FICTICIO01",
  deMim: false,
  grupo: false,
  remetente: "5511912345678@s.whatsapp.net",
  texto: "Quanto vendi ontem?",
  recebidaEm: AGORA,
  ...troca,
});

describe("a triagem de uma mensagem recebida", () => {
  it("texto do contato vira mensagem, com o telefone normalizado", () => {
    assert.deepEqual(triar(mensagem(), "instancia-do-duke"), {
      tipo: "mensagem",
      idExterno: "3EB0FICTICIO01",
      telefone: "5511912345678",
      contato: "5511912345678@s.whatsapp.net",
      conteudo: "TEXTO",
      texto: "Quanto vendi ontem?",
      recebidaEm: AGORA,
    });
  });

  it("acerta o nono dígito: o mesmo aparelho é o mesmo telefone", () => {
    const antigo = triar(
      mensagem({ remetente: "551198765432@s.whatsapp.net", texto: " oi " }),
      "instancia-do-duke",
    );
    assert.ok(antigo.tipo === "mensagem");
    // Oito dígitos começando em 9: celular antigo, ganha o nono dígito.
    assert.equal(antigo.telefone, "5511998765432");
    assert.equal(antigo.texto, "oi");
  });

  it("descarta outra instância, grupo, o próprio número e contato sem telefone", () => {
    const casos: [Partial<MensagemRecebida>, string][] = [
      [{ instancia: "outra-instancia" }, "outra-instancia"],
      [{ grupo: true }, "grupo"],
      [{ remetente: "120363000000000000@g.us" }, "grupo"],
      [{ deMim: true }, "do-proprio-numero"],
      [{ remetente: "987654321098765@lid" }, "sem-telefone"],
      [{ remetente: "" }, "sem-telefone"],
    ];
    for (const [troca, motivo] of casos) {
      assert.deepEqual(triar(mensagem(troca), "instancia-do-duke"), {
        tipo: "descartar",
        motivo,
      });
    }
  });

  it("o que não é só texto não é lido — nem a foto com legenda", () => {
    for (const troca of [
      { texto: undefined },
      { texto: "   " },
      { texto: "olha essa nota", midia: { idMensagem: "3EB0FICTICIO01" } },
      { texto: undefined, midia: { idMensagem: "3EB0FICTICIO01" } },
    ]) {
      const triagem = triar(mensagem(troca), "instancia-do-duke");
      assert.ok(triagem.tipo === "mensagem");
      assert.equal(triagem.conteudo, "NAO_SUPORTADO");
      assert.equal(triagem.texto, null);
    }
  });

  it("texto grande demais é marcado e não segue para o modelo", () => {
    const noLimite = triar(
      mensagem({ texto: "x".repeat(LIMITE_DO_TEXTO) }),
      "instancia-do-duke",
    );
    assert.ok(noLimite.tipo === "mensagem");
    assert.equal(noLimite.conteudo, "TEXTO");

    const acima = triar(
      mensagem({ texto: "x".repeat(LIMITE_DO_TEXTO + 1) }),
      "instancia-do-duke",
    );
    assert.ok(acima.tipo === "mensagem");
    assert.equal(acima.conteudo, "GRANDE_DEMAIS");
    assert.equal(acima.texto, null);
  });
});

describe("a idade da mensagem", () => {
  it("passa de 15 minutos, é antiga; sem horário atestado, também", () => {
    assert.equal(IDADE_MAXIMA_MS, 900_000);
    const ha = (ms: number) => new Date(AGORA.getTime() - ms);
    assert.equal(ehAntiga(ha(0), AGORA), false);
    assert.equal(ehAntiga(ha(IDADE_MAXIMA_MS), AGORA), false);
    assert.equal(ehAntiga(ha(IDADE_MAXIMA_MS + 1), AGORA), true);
    assert.equal(ehAntiga(null, AGORA), true);
    // Relógio do aparelho um pouco adiantado não torna a mensagem antiga.
    assert.equal(ehAntiga(new Date(AGORA.getTime() + 30_000), AGORA), false);
  });
});
