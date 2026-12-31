import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  mascaraTelefone,
  tipoDoCurriculo,
  validarCandidatura,
} from "./candidaturas";
import {
  alocarMesas,
  disponibilidade,
  gerarCodigo,
  horariosDoDia,
  mesasLivres,
  podeCancelar,
  prepararReserva,
  visaoPublica,
  type Reserva,
} from "./reservas";
import type { Loja, Mesa, RegrasDeReserva } from "./types";

const mesas: Mesa[] = [
  { id: "M1", lugares: 2, ambiente: "Salão" },
  { id: "M2", lugares: 4, ambiente: "Salão", juntaCom: ["M3"] },
  { id: "M3", lugares: 4, ambiente: "Salão", juntaCom: ["M4"] },
  { id: "M4", lugares: 4, ambiente: "Salão" },
  { id: "V1", lugares: 6, ambiente: "Varanda" },
];
const regras = (extra: Partial<RegrasDeReserva> = {}): RegrasDeReserva => ({
  ativa: true,
  mesas,
  duracaoMin: 90,
  intervaloMin: 15,
  passoMin: 30,
  antecedenciaMinMin: 60,
  antecedenciaMaxDias: 30,
  grupoMaximo: 12,
  toleranciaMin: 15,
  ...extra,
});
const loja = (
  r: Partial<RegrasDeReserva> = {},
  extra: Partial<Loja> = {},
): Loja => ({
  id: "a",
  nome: "Loja A",
  servicos: [],
  fusoHorario: "America/Fortaleza",
  canais: {},
  horarios: [0, 1, 2, 3, 4, 5, 6].map((dia) => ({
    dia,
    salao: [{ abre: "18:00", fecha: "23:00" }],
  })),
  reservas: regras(r),
  ...extra,
});
const em = (local: string) => new Date(`${local}:00-03:00`);
const AGORA = em("2026-12-28T10:00"); // segunda
const DIA = "2026-12-29";
const res = (
  hora: string,
  mesasIds: string[],
  pessoas = 2,
  extra: Partial<Reserva> = {},
): Reserva => {
  const [h, m] = hora.split(":").map(Number);
  return {
    id: hora + mesasIds,
    codigo: "X",
    lojaId: "a",
    data: DIA,
    hora,
    inicioMin: h * 60 + m,
    fimMin: h * 60 + m + 90,
    pessoas,
    mesas: mesasIds,
    nome: "Fulano de Tal",
    telefone: "84999990000",
    status: "solicitada",
    criadoEm: "",
    historico: [],
    ...extra,
  };
};
const horas = (
  l: Loja,
  rs: Reserva[],
  pessoas: number,
  extra: object = {},
  agora = AGORA,
) => disponibilidade(l, rs, { data: DIA, pessoas, ...extra }, agora, []);
const livres = (hs: ReturnType<typeof horas>) =>
  hs.filter((h) => h.disponivel).map((h) => h.hora);

describe("horários de reserva", () => {
  it("sem janela própria: do abrir do salão até caber a ocupação inteira", () => {
    assert.deepEqual(
      horariosDoDia(loja(), regras(), DIA, []).map((m) => m / 60),
      [18, 18.5, 19, 19.5, 20, 20.5, 21, 21.5],
    );
  });
  it("janela própria por dia da semana; dia sem janela não tem horário", () => {
    const r = regras({ janelas: [{ dia: 2, inicio: "19:00", fim: "20:00" }] });
    assert.deepEqual(horariosDoDia(loja(), r, DIA, []), [1140, 1170, 1200]);
    assert.deepEqual(horariosDoDia(loja(), r, "2026-12-30", []), []);
  });
  it("dia fechado, data especial fechada, data inválida e reservas desligadas: nenhum horário", () => {
    assert.deepEqual(horariosDoDia(loja(), regras(), DIA, [DIA]), []);
    assert.deepEqual(
      horariosDoDia(
        loja({}, { datasEspeciais: [{ data: DIA, tipo: "fechado" }] }),
        regras(),
        DIA,
        [],
      ),
      [],
    );
    assert.deepEqual(horariosDoDia(loja(), regras(), "2026-02-31x", []), []);
    assert.deepEqual(
      horariosDoDia(loja(), regras({ ativa: false }), DIA, []),
      [],
    );
  });
  it("data especial com horário próprio muda os horários de reserva", () => {
    const l = loja(
      {},
      {
        datasEspeciais: [
          {
            data: DIA,
            tipo: "horario",
            salao: [{ abre: "11:00", fecha: "13:00" }],
          },
        ],
      },
    );
    assert.deepEqual(horariosDoDia(l, regras(), DIA, []), [660, 690]);
  });
});

describe("alocação de mesas", () => {
  it("a menor mesa em que o grupo cabe", () => {
    assert.deepEqual(alocarMesas(mesas, 2), ["M1"]);
    assert.deepEqual(alocarMesas(mesas, 3), ["M2"]);
    assert.deepEqual(alocarMesas(mesas, 6), ["V1"]);
  });
  it("une mesas vizinhas quando nenhuma comporta o grupo, com o mínimo de lugares sobrando", () => {
    assert.deepEqual(alocarMesas(mesas, 8), ["M2", "M3"]);
    assert.deepEqual(alocarMesas(mesas, 12), ["M2", "M3", "M4"]);
    assert.deepEqual(alocarMesas(mesas, 7, "Salão"), ["M2", "M3"]);
  });
  it("não une mesas que não são vizinhas, nem passa do limite de mesas", () => {
    assert.equal(alocarMesas([mesas[0], mesas[3]], 5), null);
    assert.equal(alocarMesas(mesas, 13), null);
    assert.equal(alocarMesas(mesas, 12, undefined, 2), null);
  });
  it("respeita o ambiente pedido", () => {
    assert.deepEqual(alocarMesas(mesas, 2, "Varanda"), ["V1"]);
    assert.equal(alocarMesas(mesas, 7, "Varanda"), null);
  });
});

describe("disponibilidade", () => {
  it("mesa ocupada volta a ficar livre só depois da ocupação mais a folga", () => {
    const rs = [res("19:00", ["V1"], 6)]; // ocupa 19:00–20:30, folga até 20:45
    assert.deepEqual(
      mesasLivres(regras(), rs, DIA, 20 * 60 + 30)
        .map((m) => m.id)
        .includes("V1"),
      false,
    );
    assert.deepEqual(
      mesasLivres(regras(), rs, DIA, 21 * 60)
        .map((m) => m.id)
        .includes("V1"),
      true,
    );
    // quem chega antes também precisa terminar com folga: 17:30 + 90 + 15 = 19:15 > 19:00
    assert.equal(
      mesasLivres(regras(), rs, DIA, 17 * 60 + 30).some((m) => m.id === "V1"),
      false,
    );
  });
  it("lota quando acabam as mesas do ambiente; outro ambiente continua", () => {
    const rs = [res("19:00", ["V1"], 6)];
    const h = horas(loja(), rs, 5, { ambiente: "Varanda" });
    assert.equal(h.find((x) => x.hora === "19:00")!.motivo, "lotado");
    assert.equal(h.find((x) => x.hora === "21:00")!.disponivel, true);
    assert.equal(
      horas(loja(), rs, 4, { ambiente: "Salão" }).find(
        (x) => x.hora === "19:00",
      )!.disponivel,
      true,
    );
  });
  it("reserva cancelada ou de quem não veio libera a mesa", () => {
    for (const status of ["cancelada", "nao_compareceu"] as const) {
      const h = horas(loja(), [res("19:00", ["V1"], 6, { status })], 6, {
        ambiente: "Varanda",
      });
      assert.equal(h.find((x) => x.hora === "19:00")!.disponivel, true);
    }
  });
  it("limite de pessoas ao mesmo tempo vale mesmo com mesa livre", () => {
    const l = loja({ limiteSimultaneo: 8 });
    const rs = [res("19:00", ["V1"], 6)];
    assert.equal(
      horas(l, rs, 3).find((x) => x.hora === "19:30")!.motivo,
      "lotado",
    );
    assert.equal(
      horas(l, rs, 2).find((x) => x.hora === "19:30")!.disponivel,
      true,
    );
    assert.equal(
      horas(l, rs, 3).find((x) => x.hora === "20:30")!.disponivel,
      true,
    );
  });
  it("bloqueio de horário e de dia inteiro", () => {
    const l = loja({
      bloqueios: [
        { data: DIA, inicio: "19:00", fim: "20:00", motivo: "evento" },
      ],
    });
    const h = horas(l, [], 2);
    assert.equal(h.find((x) => x.hora === "18:00")!.motivo, "bloqueado"); // ocuparia até 19:30
    assert.equal(h.find((x) => x.hora === "20:00")!.disponivel, true);
    assert.deepEqual(
      livres(horas(loja({ bloqueios: [{ data: DIA }] }), [], 2)),
      [],
    );
  });
  it("horário que já passou e antecedência mínima no próprio dia", () => {
    const h = horas(loja(), [], 2, {}, em("2026-12-29T18:40"));
    assert.equal(h.find((x) => x.hora === "18:30")!.motivo, "passou");
    assert.equal(h.find((x) => x.hora === "19:30")!.motivo, "antecedencia");
    assert.equal(h.find((x) => x.hora === "20:00")!.disponivel, true);
  });
  it("dia passado e além da antecedência máxima", () => {
    assert.deepEqual(
      livres(
        disponibilidade(
          loja(),
          [],
          { data: "2026-12-27", pessoas: 2 },
          AGORA,
          [],
        ),
      ),
      [],
    );
    assert.deepEqual(
      livres(
        disponibilidade(
          loja({ antecedenciaMaxDias: 3 }),
          [],
          { data: "2027-01-05", pessoas: 2 },
          AGORA,
          [],
        ),
      ),
      [],
    );
  });
  it("reservas de outra loja não contam", () => {
    assert.equal(
      horas(loja(), [res("19:00", ["V1"], 6, { lojaId: "outra" })], 6, {
        ambiente: "Varanda",
      }).find((x) => x.hora === "19:00")!.disponivel,
      true,
    );
  });
});

describe("criar reserva", () => {
  const dados = (extra: object = {}) => ({
    lojaId: "a",
    data: DIA,
    hora: "19:00",
    pessoas: 4,
    nome: "Maria da Silva",
    telefone: "(84) 99999-1111",
    aceite: true,
    ...extra,
  });
  const tentar = (
    extra: object = {},
    rs: Reserva[] = [],
    l: Loja | undefined = loja(),
  ) => prepararReserva(l, rs, dados(extra), AGORA, []);
  it("válida: devolve a mesa, o intervalo e o telefone só com dígitos", () => {
    assert.deepEqual(tentar(), {
      ok: true,
      mesas: ["M2"],
      inicioMin: 1140,
      fimMin: 1230,
      telefone: "84999991111",
    });
  });
  it("recusa dado inválido, com o campo e a mensagem", () => {
    const campo = (extra: object) => {
      const r = tentar(extra);
      return r.ok ? "ok" : r.campo;
    };
    assert.equal(campo({ nome: "Ma" }), "nome");
    assert.equal(campo({ telefone: "9999" }), "telefone");
    assert.equal(campo({ pessoas: 0 }), "pessoas");
    assert.equal(campo({ pessoas: 2.5 }), "pessoas");
    assert.equal(campo({ pessoas: 13 }), "pessoas");
    assert.equal(campo({ data: "amanhã" }), "data");
    assert.equal(campo({ hora: "17:00" }), "hora");
    assert.equal(campo({ ambiente: "Terraço" }), "ambiente");
    assert.equal(campo({ aceite: false }), "aceite");
    assert.equal(campo({ observacoes: "x".repeat(1001) }), "observacoes");
  });
  it("horário que lotou entre a escolha e o envio é recusado", () => {
    const cheio = [
      res("19:00", ["M2", "M3", "M4"], 12),
      res("19:00", ["V1"], 6),
    ];
    const r = tentar({}, cheio);
    assert.equal(r.ok, false);
    assert.match((r as { mensagem: string }).mensagem, /lotar/);
  });
  it("o mesmo WhatsApp não segura dois horários no mesmo dia", () => {
    const r = tentar({ hora: "21:30" }, [
      res("19:00", ["M1"], 2, { telefone: "84999991111" }),
    ]);
    assert.equal(r.ok, false);
    assert.equal(
      tentar({ hora: "21:30" }, [
        res("19:00", ["M1"], 2, {
          telefone: "84999991111",
          status: "cancelada",
        }),
      ]).ok,
      true,
    );
  });
  it("loja inexistente ou sem reservas", () => {
    assert.equal(prepararReserva(undefined, [], dados(), AGORA, []).ok, false);
    assert.equal(tentar({}, [], loja({ ativa: false })).ok, false);
  });
  it("código sem caracteres que se confundem; visão pública sem telefone nem sobrenome", () => {
    let i = 0;
    const c = gerarCodigo((n) => i++ % n);
    assert.equal(c.length, 8);
    assert.doesNotMatch(
      gerarCodigo(() => 0) + gerarCodigo((n) => n - 1) + c,
      /[01OI]/,
    );
    const v = visaoPublica(
      res("19:00", ["M1"], 2, {
        nome: "Maria da Silva",
        observacoes: "surpresa",
      }),
    );
    assert.equal(v.primeiroNome, "Maria");
    assert.equal(JSON.stringify(v).includes("8499999"), false);
    assert.equal(JSON.stringify(v).includes("Silva"), false);
    assert.equal(JSON.stringify(v).includes("surpresa"), false);
  });
  it("cancelamento pelo cliente só antes do horário e só de reserva em aberto", () => {
    const r = res("19:00", ["M1"]);
    assert.equal(podeCancelar(r, loja(), em("2026-12-29T18:59")), true);
    assert.equal(podeCancelar(r, loja(), em("2026-12-29T19:00")), false);
    assert.equal(
      podeCancelar({ ...r, status: "cancelada" }, loja(), AGORA),
      false,
    );
    assert.equal(
      podeCancelar({ ...r, status: "compareceu" }, loja(), AGORA),
      false,
    );
  });
});

describe("candidatura", () => {
  const cargos = ["Pizzaiolo", "Atendente"],
    turnos = ["Noite"];
  const d = (extra: object = {}) => ({
    nome: "João Souza",
    telefone: "84988887777",
    cargos: ["Pizzaiolo"],
    turnos: ["Noite"],
    consentimento: true,
    ...extra,
  });
  const campo = (extra: object) =>
    validarCandidatura(d(extra), cargos, turnos)?.campo ?? "ok";
  it("válida com o mínimo", () => assert.equal(campo({}), "ok"));
  it("recusa o que falta ou não existe na configuração", () => {
    assert.equal(campo({ nome: "Jo" }), "nome");
    assert.equal(campo({ telefone: "123" }), "telefone");
    assert.equal(campo({ email: "sem-arroba" }), "email");
    assert.equal(campo({ cargos: [] }), "cargos");
    assert.equal(campo({ cargos: ["Astronauta"] }), "cargos");
    assert.equal(campo({ turnos: [] }), "turnos");
    assert.equal(campo({ turnos: ["Madrugada"] }), "turnos");
    assert.equal(campo({ experiencia: "x".repeat(1001) }), "experiencia");
    assert.equal(campo({ consentimento: false }), "consentimento");
  });
  it("tipo do currículo pelos bytes, não pelo nome", () => {
    assert.equal(tipoDoCurriculo(new TextEncoder().encode("%PDF-1.7")), "pdf");
    assert.equal(tipoDoCurriculo(new Uint8Array([0x50, 0x4b, 3, 4])), "docx");
    assert.equal(
      tipoDoCurriculo(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])),
      "doc",
    );
    assert.equal(tipoDoCurriculo(new TextEncoder().encode("<script>")), null);
    assert.equal(tipoDoCurriculo(new Uint8Array([0x4d, 0x5a])), null);
  });
  it("máscara de telefone enquanto digita", () => {
    assert.equal(mascaraTelefone("84"), "(84");
    assert.equal(mascaraTelefone("849999"), "(84) 9999");
    assert.equal(mascaraTelefone("8433334444"), "(84) 3333-4444");
    assert.equal(mascaraTelefone("84999990000123"), "(84) 99999-0000");
  });
});
