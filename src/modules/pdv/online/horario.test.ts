import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { situacaoDaLoja, textoDaSituacao, type DiaDeLoja } from "./horario";

const dia = (abre = "16:30", fecha = "23:30", aberto = true): DiaDeLoja => ({
  aberto,
  abre,
  fecha,
});
const semana = (troca: Partial<Record<number, DiaDeLoja>> = {}) =>
  Array.from({ length: 7 }, (_, i) => troca[i] ?? dia());
// Horário de São Paulo é UTC-3: 20h de quarta, 30/12/2026, são 23h UTC.
const quarta20h = new Date("2026-12-30T23:00:00Z");
const quarta10h = new Date("2026-12-30T13:00:00Z");
const ver = (
  agora: Date,
  horarios = semana(),
  fechamentos: string[] = [],
  pausadaAte: Date | null = null,
) => situacaoDaLoja({ horarios, fechamentos }, pausadaAte, agora);

describe("situação da loja", () => {
  test("aberta dentro do horário informa até quando", () => {
    const s = ver(quarta20h);
    assert.equal(s.aberta, true);
    assert.equal(textoDaSituacao(s), "Aberto até 23h30");
  });
  test("antes de abrir no mesmo dia diz que abre hoje", () => {
    const s = ver(quarta10h);
    assert.equal(s.aberta, false);
    assert.equal(textoDaSituacao(s), "Fechado. Abre hoje às 16h30");
  });
  test("depois de fechar aponta para amanhã", () => {
    assert.equal(
      textoDaSituacao(ver(new Date("2026-12-31T02:45:00Z"))),
      "Fechado. Abre amanhã às 16h30",
    );
  });
  test("dias fechados pulam para o próximo dia de atendimento, pelo nome", () => {
    const s = ver(quarta20h, semana(), ["2026-12-30", "2026-12-31"]);
    assert.equal(s.aberta, false);
    assert.equal(textoDaSituacao(s), "Fechado hoje. Abre sexta-feira às 16h30");
  });
  test("mais de uma semana fechada mostra a data", () => {
    const fechamentos = Array.from({ length: 9 }, (_, i) =>
      new Date(Date.UTC(2026, 11, 30 + i)).toISOString().slice(0, 10),
    );
    assert.equal(
      textoDaSituacao(ver(quarta20h, semana(), fechamentos)),
      "Fechado hoje. Abre sexta-feira, 08/01, às 16h30",
    );
  });
  test("horário que passa da meia-noite continua aberto na madrugada", () => {
    const horarios = semana({ 3: dia("18:00", "02:00"), 4: dia("18:00") });
    const s = ver(new Date("2026-12-31T04:30:00Z"), horarios);
    assert.equal(s.aberta, true);
    assert.equal(textoDaSituacao(s), "Aberto até 2h");
  });
  test("a madrugada de um dia fechado não abre pela véspera fechada", () => {
    const horarios = semana({ 3: dia("18:00", "02:00") });
    assert.equal(
      ver(new Date("2026-12-31T04:30:00Z"), horarios, ["2026-12-30"]).aberta,
      false,
    );
  });
  test("pausa fecha os pedidos e diz quando volta; vencida, não atrapalha", () => {
    const s = ver(quarta20h, semana(), [], new Date("2026-12-30T23:45:00Z"));
    assert.equal(s.aberta, false);
    assert.equal(textoDaSituacao(s), "Pedidos pausados. Voltamos às 20h45");
    assert.equal(ver(quarta20h, semana(), [], quarta10h).aberta, true);
  });
  test("pausa que atravessa o fechamento aponta para a próxima abertura", () => {
    assert.equal(
      textoDaSituacao(
        ver(quarta20h, semana(), [], new Date("2026-12-31T08:00:00Z")),
      ),
      "Fechado. Abre amanhã às 16h30",
    );
  });
  test("pausa feita antes de abrir adia a abertura prometida", () => {
    assert.equal(
      textoDaSituacao(
        ver(quarta10h, semana(), [], new Date("2026-12-31T08:00:00Z")),
      ),
      "Fechado. Abre amanhã às 16h30",
    );
    assert.equal(
      textoDaSituacao(
        ver(quarta10h, semana(), [], new Date("2026-12-30T21:00:00Z")),
      ),
      "Fechado. Abre hoje às 18h",
    );
  });
  test("sem nenhum dia de atendimento só diz que está fechada", () => {
    const fechada = Array.from({ length: 7 }, () =>
      dia("16:30", "23:30", false),
    );
    assert.equal(textoDaSituacao(ver(quarta20h, fechada)), "Fechado");
  });
});
