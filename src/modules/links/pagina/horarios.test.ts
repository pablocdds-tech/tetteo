import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { avisoDeFechamentos, estadoDaLoja } from "./horarios";
import type { Loja } from "./types";

const semana = (h: object) =>
  [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ dia, ...h }));
const loja = (extra: Partial<Loja> = {}): Loja => ({
  id: "a",
  nome: "Loja A",
  servicos: [],
  fusoHorario: "America/Fortaleza",
  canais: {},
  horarios: semana({
    salao: [{ abre: "17:00", fecha: "00:00" }],
    delivery: [{ abre: "16:45", fecha: "01:00" }],
  }),
  ...extra,
});
// Fortaleza é UTC-3 o ano todo. 29/12/2026 é terça.
const em = (local: string) => new Date(`${local}:00-03:00`);
const FECHADOS = ["2026-12-31", "2027-01-01"];

describe("estado da loja (casos observados na referência)", () => {
  it("antes de abrir: delivery abre primeiro, em duas linhas", () => {
    const e = estadoDaLoja(loja(), em("2026-12-29T15:00"), FECHADOS);
    assert.equal(e.texto, "Delivery abre às 16h45");
    assert.equal(e.duasLinhas, true);
    assert.equal(e.aberto, false);
  });
  it("16h50: só delivery; 20h: aberto; 00h30: só delivery; 01h30: fechado", () => {
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-29T16:50"), FECHADOS).texto,
      "Só delivery agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-29T20:00"), FECHADOS).texto,
      "Aberto agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T00:30"), FECHADOS).texto,
      "Só delivery agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T01:30"), FECHADOS).texto,
      "Delivery abre às 16h45",
    );
  });
  it("limites exatos: abre no minuto de abertura e fecha no minuto de fechamento", () => {
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-29T16:44"), FECHADOS).aberto,
      false,
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-29T16:45"), FECHADOS).aberto,
      true,
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-29T23:59"), FECHADOS).texto,
      "Aberto agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T00:00"), FECHADOS).texto,
      "Só delivery agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T00:59"), FECHADOS).aberto,
      true,
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T01:00"), FECHADOS).aberto,
      false,
    );
  });
  it("linha de horários e aviso de fechamentos", () => {
    const e = estadoDaLoja(loja(), em("2026-12-29T20:00"), FECHADOS);
    assert.equal(
      e.horasHoje,
      "Hoje: salão das 17h00 às 00h00 · delivery das 16h45 às 01h00",
    );
    assert.equal(e.avisoFechados, "Fechamos em 31/12 e 01/01");
  });
  it("dia fechado: 'Fechado hoje' e quando volta", () => {
    const e = estadoDaLoja(loja(), em("2026-12-31T12:00"), FECHADOS);
    assert.equal(e.texto, "Fechado hoje");
    assert.equal(e.horasHoje, "Fechado hoje · Voltamos sáb às 16h45");
  });
  it("véspera de dia fechado: aberto até o fim do turno, inclusive depois da meia-noite", () => {
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-30T23:00"), FECHADOS).texto,
      "Aberto agora",
    );
    assert.equal(
      estadoDaLoja(loja(), em("2026-12-31T00:30"), FECHADOS).texto,
      "Só delivery agora",
    );
  });
  it("madrugada depois de um dia fechado não herda turno", () => {
    assert.equal(
      estadoDaLoja(loja(), em("2027-01-02T00:30"), FECHADOS).aberto,
      false,
    );
  });
  it("sem delivery separado: 'Hoje das X às Y' e 'Abre às'", () => {
    const l = loja({
      horarios: semana({ salao: [{ abre: "18:00", fecha: "23:00" }] }),
    });
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T10:00")).texto,
      "Abre às 18h00",
    );
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T19:00")).horasHoje,
      "Hoje das 18h00 às 23h00",
    );
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T23:30")).texto,
      "Abre amanhã às 18h00",
    );
  });
  it("delivery que só estende o fechamento: 'delivery até'", () => {
    const l = loja({
      horarios: semana({
        salao: [{ abre: "17:00", fecha: "00:00" }],
        delivery: [{ abre: "17:00", fecha: "01:00" }],
      }),
    });
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T19:00")).horasHoje,
      "Hoje: salão das 17h00 às 00h00 · delivery até 01h00",
    );
  });
  it("loja sem horário nenhum: 'Fechado'", () => {
    assert.equal(
      estadoDaLoja(loja({ horarios: [] }), em("2026-12-29T19:00")).texto,
      "Fechado",
    );
  });
  it("dia da semana sem expediente: aponta o próximo dia pelo nome", () => {
    const l = loja({
      horarios: [{ dia: 5, salao: [{ abre: "18:00", fecha: "23:00" }] }],
    }); // só sexta
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T19:00")).texto,
      "Abre sex às 18h00",
    );
  });
});

describe("regras próprias (propostas)", () => {
  it("vários intervalos no dia: almoço e jantar", () => {
    const l = loja({
      horarios: semana({
        salao: [
          { abre: "11:00", fecha: "14:00" },
          { abre: "18:00", fecha: "23:00" },
        ],
      }),
    });
    assert.equal(estadoDaLoja(l, em("2026-12-29T12:00")).aberto, true);
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T15:00")).texto,
      "Abre às 18h00",
    );
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T12:00")).horasHoje,
      "Hoje das 11h00 às 14h00 e das 18h00 às 23h00",
    );
  });
  it("retirada como serviço à parte", () => {
    const l = loja({
      horarios: semana({
        salao: [{ abre: "18:00", fecha: "23:00" }],
        retirada: [{ abre: "17:00", fecha: "23:00" }],
      }),
    });
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T17:30")).texto,
      "Só retirada agora",
    );
  });
  it("data especial com horário próprio vence o dia fechado geral", () => {
    const l = loja({
      datasEspeciais: [
        {
          data: "2026-12-31",
          tipo: "horario",
          salao: [{ abre: "11:00", fecha: "15:00" }],
          mensagem: "Almoço de fim de ano",
        },
      ],
    });
    const e = estadoDaLoja(l, em("2026-12-31T12:00"), FECHADOS);
    assert.equal(e.aberto, true);
    assert.equal(e.motivo, "data_especial");
    assert.equal(e.mensagem, "Almoço de fim de ano");
  });
  it("fechamento excepcional da loja vence o horário semanal", () => {
    const l = loja({
      datasEspeciais: [{ data: "2026-12-29", tipo: "fechado" }],
    });
    assert.equal(estadoDaLoja(l, em("2026-12-29T20:00")).texto, "Fechado hoje");
  });
  it("pausa manual vence tudo, e expira sozinha", () => {
    const l = loja({
      pausa: {
        ativa: true,
        ate: "2026-12-29T21:00:00-03:00",
        mensagem: "Voltamos às 21h",
      },
    });
    const e = estadoDaLoja(l, em("2026-12-29T20:00"));
    assert.equal(e.aberto, false);
    assert.equal(e.motivo, "pausa");
    assert.equal(e.horasHoje, "Voltamos às 21h");
    assert.equal(estadoDaLoja(l, em("2026-12-29T21:30")).aberto, true);
  });
  it("fuso horário da loja decide o dia e a hora", () => {
    const l = loja({ fusoHorario: "America/Manaus" }); // UTC-4
    assert.equal(
      estadoDaLoja(l, em("2026-12-29T17:30")).texto,
      "Delivery abre às 16h45",
    ); // 16h30 em Manaus
  });
  it("horário inválido não abre a loja por engano", () => {
    const l = loja({
      horarios: semana({ salao: [{ abre: "25:00", fecha: "xx" }] }),
    });
    assert.equal(estadoDaLoja(l, em("2026-12-29T20:00")).aberto, false);
  });
  it("aviso de fechamentos considera só os próximos 15 dias e exclui hoje", () => {
    assert.equal(
      avisoDeFechamentos(loja(), "2026-12-31", FECHADOS),
      "Fechamos em 01/01",
    );
    assert.equal(avisoDeFechamentos(loja(), "2026-12-01", FECHADOS), "");
  });
});
