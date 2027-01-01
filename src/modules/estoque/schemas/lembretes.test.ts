import assert from "node:assert/strict";
import { test } from "node:test";

import {
  diaDevido,
  lembretesDeRotina,
  type QuemOlha,
  type RotinaParaLembrar,
} from "./lembretes";

const FUSO = "America/Fortaleza";
/** Um instante pelo relógio da loja (UTC−3). */
const naLoja = (dia: string, hora: string) =>
  new Date(`${dia}T${hora}:00-03:00`);

const rotina = (extra: Partial<RotinaParaLembrar> = {}): RotinaParaLembrar => ({
  id: "r1",
  nome: "Contagem da praça",
  recorrencia: "DIARIA",
  diaDaSemana: null,
  diaDoMes: null,
  horarioLimite: "10:00",
  obrigatoria: true,
  responsavelId: "ana",
  responsavel: "Ana",
  conferenteId: "bia",
  ultimaEntregueNoDia: null,
  contagemEmAndamentoId: null,
  ...extra,
});

const ana: QuemOlha = {
  usuarioId: "ana",
  podeContar: true,
  podeConferir: false,
};
const bia: QuemOlha = {
  usuarioId: "bia",
  podeContar: false,
  podeConferir: true,
};
const caio: QuemOlha = {
  usuarioId: "caio",
  podeContar: true,
  podeConferir: true,
};

test("longe do limite não há lembrete", () => {
  assert.deepEqual(
    lembretesDeRotina([rotina()], ana, naLoja("2027-01-10", "08:00"), FUSO),
    [],
  );
});

test("a uma hora do limite, o responsável é lembrado — e só ele", () => {
  const agora = naLoja("2027-01-10", "09:25");
  const [l] = lembretesDeRotina([rotina()], ana, agora, FUSO);
  assert.equal(l.situacao, "PERTO_DO_LIMITE");
  assert.equal(l.papel, "RESPONSAVEL");
  assert.equal(
    l.texto,
    "Contagem da praça: faltam 35 min para o limite das 10:00.",
  );
  assert.deepEqual(lembretesDeRotina([rotina()], bia, agora, FUSO), []);
  assert.deepEqual(lembretesDeRotina([rotina()], caio, agora, FUSO), []);
});

test("passou do limite: atrasada para o responsável e para o conferente", () => {
  const agora = naLoja("2027-01-10", "11:30");
  const [daAna] = lembretesDeRotina([rotina()], ana, agora, FUSO);
  assert.equal(daAna.situacao, "ATRASADA");
  assert.equal(
    daAna.texto,
    "Contagem da praça está atrasada: o limite era 10:00 de hoje (passou há 1 h 30 min).",
  );
  const [daBia] = lembretesDeRotina([rotina()], bia, agora, FUSO);
  assert.equal(daBia.papel, "CONFERENTE");
  assert.match(daBia.texto, /Quem conta: Ana\. Você é quem confere\./);
  // Quem não é nem um nem outro não vê.
  assert.deepEqual(lembretesDeRotina([rotina()], caio, agora, FUSO), []);
});

test("contagem enviada hoje cumpre a parte de quem conta", () => {
  const entregue = rotina({ ultimaEntregueNoDia: "2027-01-10" });
  assert.deepEqual(
    lembretesDeRotina([entregue], ana, naLoja("2027-01-10", "11:30"), FUSO),
    [],
  );
  // A de ontem não vale para hoje.
  const ontem = rotina({ ultimaEntregueNoDia: "2027-01-09" });
  assert.equal(
    lembretesDeRotina([ontem], ana, naLoja("2027-01-10", "11:30"), FUSO).length,
    1,
  );
});

test("contagem começada e não enviada continua lembrando, e diz isso", () => {
  const [l] = lembretesDeRotina(
    [rotina({ contagemEmAndamentoId: "c1" })],
    ana,
    naLoja("2027-01-10", "09:50"),
    FUSO,
  );
  assert.equal(l.contagemEmAndamentoId, "c1");
  assert.match(l.texto, /começada e ainda não foi enviada/);
});

test("sem responsável, lembra quem pode contar; sem conferente, quem pode conferir", () => {
  const solta = rotina({
    responsavelId: null,
    responsavel: null,
    conferenteId: null,
  });
  const agora = naLoja("2027-01-10", "11:00");
  assert.equal(
    lembretesDeRotina([solta], ana, agora, FUSO)[0].papel,
    "RESPONSAVEL",
  );
  const [daBia] = lembretesDeRotina([solta], bia, agora, FUSO);
  assert.equal(daBia.papel, "CONFERENTE");
  assert.match(daBia.texto, /Quem conta: ninguém definido/);
});

test("rotina opcional e rotina do dia sem horário limite não lembram", () => {
  const agora = naLoja("2027-01-10", "23:00");
  assert.deepEqual(
    lembretesDeRotina([rotina({ obrigatoria: false })], ana, agora, FUSO),
    [],
  );
  assert.deepEqual(
    lembretesDeRotina([rotina({ horarioLimite: null })], ana, agora, FUSO),
    [],
  );
});

test("semanal que passou do dia sem ser feita está atrasada desde aquele dia", () => {
  // 10/01/2027 é domingo; a rotina é de sexta (5) → devida em 08/01.
  const semanal = rotina({ recorrencia: "SEMANAL", diaDaSemana: 5 });
  assert.equal(diaDevido(semanal, "2027-01-10"), "2027-01-08");
  const [l] = lembretesDeRotina(
    [semanal],
    ana,
    naLoja("2027-01-10", "08:00"),
    FUSO,
  );
  assert.equal(l.situacao, "ATRASADA");
  assert.equal(
    l.texto,
    "Contagem da praça está atrasada: era para 08/01, até 10:00.",
  );
  // Feita na sexta: em dia até a próxima sexta.
  assert.deepEqual(
    lembretesDeRotina(
      [
        rotina({
          recorrencia: "SEMANAL",
          diaDaSemana: 5,
          ultimaEntregueNoDia: "2027-01-08",
        }),
      ],
      ana,
      naLoja("2027-01-10", "08:00"),
      FUSO,
    ),
    [],
  );
});

test("mensal: o dia devido é o último dia marcado, limitado a 28", () => {
  const mensal = {
    recorrencia: "MENSAL" as const,
    diaDaSemana: null,
    diaDoMes: 31,
  };
  assert.equal(diaDevido(mensal, "2027-03-30"), "2027-03-28");
  assert.equal(diaDevido(mensal, "2027-03-10"), "2027-02-28");
  assert.equal(
    diaDevido({ ...mensal, diaDoMes: 1 }, "2027-01-01"),
    "2027-01-01",
  );
  assert.equal(
    diaDevido({ ...mensal, diaDoMes: 5 }, "2027-01-02"),
    "2026-12-05",
  );
});

test("o relógio é o da loja: 12:30 UTC ainda são 09:30 em Fortaleza", () => {
  const [l] = lembretesDeRotina(
    [rotina()],
    ana,
    new Date("2027-01-10T12:30:00Z"),
    FUSO,
  );
  assert.equal(l.situacao, "PERTO_DO_LIMITE");
});

test("atrasadas vêm antes das que estão perto do limite", () => {
  const lista = lembretesDeRotina(
    [
      rotina({ id: "a", nome: "A perto", horarioLimite: "12:00" }),
      rotina({ id: "b", nome: "B atrasada", horarioLimite: "09:00" }),
    ],
    ana,
    naLoja("2027-01-10", "11:30"),
    FUSO,
  );
  assert.deepEqual(
    lista.map((l) => l.rotinaId),
    ["b", "a"],
  );
});
