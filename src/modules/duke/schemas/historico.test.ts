import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AVISOS } from "../avisos";
import {
  autorDaMensagem,
  conversaEmAndamento,
  planoNoLimite,
  resumoDaConversa,
  situacaoDaConversa,
  type MensagemDoHistorico,
} from "./historico";

let ordem = 0;
const linha = (m: Partial<MensagemDoHistorico>): MensagemDoHistorico => ({
  ordem: ++ordem,
  direcao: "ENTRADA",
  tipo: "TEXTO",
  texto: null,
  ferramenta: null,
  entrada: null,
  ok: null,
  duracaoMs: null,
  modelo: null,
  tokensDeEntrada: null,
  tokensDeSaida: null,
  criadoEm: new Date("2026-12-31T12:00:00.000Z"),
  ...m,
});

const consulta = (ferramenta: string, ok = true) =>
  linha({ direcao: "INTERNA", tipo: "FERRAMENTA", ferramenta, ok });

const resposta = (entrada: number, saida: number, modelo = "modelo-a") =>
  linha({
    direcao: "SAIDA",
    tipo: "TEXTO",
    texto: "resposta",
    modelo,
    tokensDeEntrada: entrada,
    tokensDeSaida: saida,
  });

describe("o resumo de uma conversa", () => {
  it("conta as perguntas, junta as consultas sem repetir e soma o consumo", () => {
    const resumo = resumoDaConversa([
      linha({ texto: "quanto vendeu hoje?" }),
      consulta("movimento_de_hoje"),
      resposta(1700, 20),
      linha({ tipo: "AUDIO", texto: "e ontem?" }),
      consulta("vendas_do_periodo"),
      consulta("vendas_do_periodo"),
      consulta("caixas_recentes", false),
      resposta(2100, 35),
    ]);
    assert.deepEqual(resumo, {
      perguntas: 2,
      consultas: ["movimento_de_hoje", "vendas_do_periodo", "caixas_recentes"],
      consultasComFalha: 1,
      modelos: ["modelo-a"],
      tokensDeEntrada: 3800,
      tokensDeSaida: 55,
      avisos: 0,
    });
  });

  it("aviso fixo não tem modelo nem consumo, e é contado à parte", () => {
    const resumo = resumoDaConversa([
      linha({ tipo: "FOTO", texto: "[foto]" }),
      linha({ direcao: "SAIDA", tipo: "AVISO", texto: AVISOS.fotoFalhou }),
    ]);
    assert.equal(resumo.perguntas, 1);
    assert.equal(resumo.avisos, 1);
    assert.deepEqual(resumo.modelos, []);
    assert.equal(resumo.tokensDeEntrada + resumo.tokensDeSaida, 0);
  });

  it("conversa vazia é tudo zero", () => {
    assert.deepEqual(resumoDaConversa([]), {
      perguntas: 0,
      consultas: [],
      consultasComFalha: 0,
      modelos: [],
      tokensDeEntrada: 0,
      tokensDeSaida: 0,
      avisos: 0,
    });
  });
});

describe("o plano está no limite?", () => {
  it("sim, quando a última fala do Duke foi o aviso do limite", () => {
    assert.equal(
      planoNoLimite({ tipo: "AVISO", texto: AVISOS.limiteDoPlano }),
      true,
    );
  });

  it("não, depois de uma resposta, de outro aviso ou sem conversa", () => {
    assert.equal(planoNoLimite({ tipo: "TEXTO", texto: "Vendeu 10." }), false);
    assert.equal(planoNoLimite({ tipo: "AVISO", texto: AVISOS.teto }), false);
    assert.equal(planoNoLimite(null), false);
  });

  it("não se deixa enganar por uma resposta que repete o texto do aviso", () => {
    assert.equal(
      planoNoLimite({ tipo: "TEXTO", texto: AVISOS.limiteDoPlano }),
      false,
    );
  });
});

describe("como a conversa e as linhas aparecem", () => {
  const AGORA = new Date("2026-12-31T15:00:00.000Z");
  const haMinutos = (minutos: number) =>
    new Date(AGORA.getTime() - minutos * 60_000);

  it("diz se a conversa está em andamento ou por que foi encerrada", () => {
    const aberta = {
      ultimaMensagemEm: haMinutos(10),
      encerradaEm: null,
      motivoDoEncerramento: null,
    };
    assert.equal(situacaoDaConversa(aberta, AGORA), "em andamento");
    assert.equal(conversaEmAndamento(aberta, AGORA), true);

    const encerrada = (motivoDoEncerramento: string) => ({
      ultimaMensagemEm: haMinutos(30),
      encerradaEm: haMinutos(20),
      motivoDoEncerramento,
    });
    assert.match(
      situacaoDaConversa(encerrada("PEDIDO"), AGORA),
      /novo assunto/,
    );
    assert.match(situacaoDaConversa(encerrada("SILENCIO"), AGORA), /3 horas/);
    assert.equal(situacaoDaConversa(encerrada("OUTRO"), AGORA), "encerrada");
    assert.equal(conversaEmAndamento(encerrada("PEDIDO"), AGORA), false);
  });

  it("conversa sem fim gravado e parada há mais de 3 horas não está em andamento", () => {
    // O fim por silêncio só é gravado quando chega a mensagem seguinte.
    const parada = {
      ultimaMensagemEm: haMinutos(3 * 60 + 1),
      encerradaEm: null,
      motivoDoEncerramento: null,
    };
    assert.equal(conversaEmAndamento(parada, AGORA), false);
    assert.equal(
      situacaoDaConversa(parada, AGORA),
      "parada há mais de 3 horas",
    );

    const noLimite = { ...parada, ultimaMensagemEm: haMinutos(3 * 60) };
    assert.equal(conversaEmAndamento(noLimite, AGORA), true);
  });

  it("nomeia quem falou", () => {
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "TEXTO" }),
      "Você",
    );
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "AUDIO" }),
      "Você, por áudio",
    );
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "FOTO" }),
      "Você, com foto",
    );
    assert.equal(autorDaMensagem({ direcao: "SAIDA", tipo: "TEXTO" }), "Duke");
    assert.equal(
      autorDaMensagem({ direcao: "SAIDA", tipo: "AVISO" }),
      "Aviso do Duke",
    );
    assert.equal(
      autorDaMensagem({ direcao: "INTERNA", tipo: "FERRAMENTA" }),
      "Consulta",
    );
    // Tipo que ainda não existe não quebra a tela.
    assert.equal(
      autorDaMensagem({ direcao: "ENTRADA", tipo: "VIDEO" }),
      "Você",
    );
    assert.equal(autorDaMensagem({ direcao: "SAIDA", tipo: "VIDEO" }), "Duke");
  });
});
