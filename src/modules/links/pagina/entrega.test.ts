import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ENTREGA_INICIAL,
  entregandoAgora,
  entregaPublica,
  escreverFaixa,
  validarFaixas,
  type Entrega,
} from "./entrega";
import { estadoDaLoja } from "./horarios";
import type { Loja } from "./types";

const FUSO = "America/Fortaleza";
const em = (hora: string) => new Date(`${hora}:00-03:00`);
const com = (nivel: "ultraRapida" | "pausada", hora: string): Entrega => ({
  ...ENTREGA_INICIAL,
  mostrar: true,
  agora: { nivel, em: em(hora).toISOString(), por: "Equipe Fictícia" },
});

describe("tempo de entrega escolhido à mão", () => {
  it("começa sem aparecer", () => {
    assert.equal(entregaPublica(null, FUSO, new Date()), null);
    assert.equal(entregaPublica(ENTREGA_INICIAL, FUSO, new Date()), null);
  });
  it("vale até o fim do expediente, mesmo depois da meia-noite", () => {
    const e = com("ultraRapida", "2027-01-01T19:00");
    for (const h of ["2027-01-01T23:30", "2027-01-02T00:40"])
      assert.equal(entregaPublica(e, FUSO, em(h))?.nivel, "ultraRapida", h);
  });
  it("esquecido, no dia seguinte volta para Rápida", () => {
    const p = entregaPublica(
      com("pausada", "2027-01-01T19:00"),
      FUSO,
      em("2027-01-02T18:00"),
    );
    assert.deepEqual([p?.nivel, p?.em], ["rapida", null]);
  });
  it("não conta ao cliente quem mudou", () => {
    const p = entregaPublica(
      com("ultraRapida", "2027-01-01T19:00"),
      FUSO,
      em("2027-01-01T20:00"),
    );
    assert.doesNotMatch(JSON.stringify(p), /Equipe/);
  });
});

describe("quando aparece", () => {
  const loja = (horarios: Loja["horarios"]): Loja => ({
    id: "l",
    nome: "Loja fictícia",
    servicos: [],
    fusoHorario: FUSO,
    horarios,
    canais: {},
  });
  // 1º de janeiro de 2027 é sexta-feira.
  const ve = (l: Loja, hora: string) =>
    entregandoAgora([l], { l: estadoDaLoja(l, em(hora), []) }, em(hora));
  it("com a loja aberta; fechada, some", () => {
    const l = loja([{ dia: 5, salao: [{ abre: "18:00", fecha: "23:00" }] }]);
    assert.equal(ve(l, "2027-01-01T19:00"), true);
    assert.equal(ve(l, "2027-01-01T15:00"), false);
  });
  it("com horário próprio de delivery, segue o dele", () => {
    const l = loja([
      {
        dia: 5,
        salao: [{ abre: "11:00", fecha: "23:00" }],
        delivery: [{ abre: "18:00", fecha: "22:00" }],
      },
    ]);
    assert.equal(ve(l, "2027-01-01T12:00"), false);
    assert.equal(ve(l, "2027-01-01T19:00"), true);
  });
});

describe("data especial", () => {
  it("horário de delivery só na data especial também vale", () => {
    const l: Loja = {
      id: "l",
      nome: "Loja fictícia",
      servicos: [],
      fusoHorario: FUSO,
      horarios: [{ dia: 5, salao: [{ abre: "11:00", fecha: "23:00" }] }],
      datasEspeciais: [
        {
          data: "2027-01-01",
          tipo: "horario",
          salao: [{ abre: "11:00", fecha: "23:00" }],
          delivery: [{ abre: "18:00", fecha: "22:00" }],
        },
      ],
      canais: {},
    };
    const ve = (hora: string) =>
      entregandoAgora([l], { l: estadoDaLoja(l, em(hora), []) }, em(hora));
    assert.equal(ve("2027-01-01T12:00"), false);
    assert.equal(ve("2027-01-01T19:00"), true);
    // Na sexta seguinte, sem data especial, volta a valer o horário da loja.
    assert.equal(ve("2027-01-08T12:00"), true);
  });
});

describe("faixas de tempo", () => {
  it("escreve em minutos e, a partir de uma hora, em horas", () => {
    assert.equal(escreverFaixa({ de: 25, ate: 35 }), "25 a 35 min");
    assert.equal(escreverFaixa({ de: 45, ate: 75 }), "45 min a 1h15");
    assert.equal(escreverFaixa({ de: 60, ate: 80 }), "1h a 1h20");
  });
  it("recusa tempo invertido, fora do limite e escala fora de ordem", () => {
    const f = ENTREGA_INICIAL.faixas;
    assert.equal(validarFaixas(f), null);
    assert.match(
      validarFaixas({ ...f, rapida: { de: 50, ate: 40 } })!,
      /Rápida.*maior/,
    );
    assert.match(
      validarFaixas({ ...f, ultraRapida: { de: NaN, ate: 30 } })!,
      /Ultra rápida.*minutos/,
    );
    assert.match(
      validarFaixas({ ...f, ultraRapida: { de: 60, ate: 70 } })!,
      /aumentar/,
    );
  });
});
