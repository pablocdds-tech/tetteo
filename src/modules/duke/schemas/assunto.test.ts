import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assuntoVenceu,
  juntarMensagens,
  MAXIMO_DE_FALHAS,
  pedeNovoAssunto,
  SILENCIO_DO_ASSUNTO_MS,
  SILENCIO_PARA_RESPONDER_MS,
  TETO_POR_HORA,
} from "./assunto";

describe("o assunto da conversa", () => {
  it("os números do desenho: 3 horas, 4 segundos, 30 por hora e 3 falhas", () => {
    assert.equal(SILENCIO_DO_ASSUNTO_MS, 10_800_000);
    assert.equal(SILENCIO_PARA_RESPONDER_MS, 4_000);
    assert.equal(TETO_POR_HORA, 30);
    assert.equal(MAXIMO_DE_FALHAS, 3);
  });

  it("recomeça quando o dono escreve só 'novo assunto'", () => {
    for (const sim of [
      "novo assunto",
      "Novo assunto.",
      "  NOVO   ASSUNTO!  ",
    ]) {
      assert.equal(pedeNovoAssunto(sim), true);
    }
    for (const nao of [
      "novo assunto: vendas de ontem",
      "quero falar de um novo assunto",
      "assunto novo",
      "",
    ]) {
      assert.equal(pedeNovoAssunto(nao), false);
    }
  });

  it("vence depois de 3 horas de silêncio", () => {
    const agora = new Date("2026-11-04T18:00:00Z");
    const ha = (ms: number) => new Date(agora.getTime() - ms);
    assert.equal(assuntoVenceu(ha(SILENCIO_DO_ASSUNTO_MS), agora), false);
    assert.equal(assuntoVenceu(ha(SILENCIO_DO_ASSUNTO_MS + 1), agora), true);
    assert.equal(assuntoVenceu(ha(60_000), agora), false);
  });

  it("mensagens seguidas viram uma pergunta só, uma por linha", () => {
    assert.equal(
      juntarMensagens(["Quanto vendi ontem?", "  e anteontem? ", "  "]),
      "Quanto vendi ontem?\ne anteontem?",
    );
    assert.equal(juntarMensagens([]), "");
  });
});
