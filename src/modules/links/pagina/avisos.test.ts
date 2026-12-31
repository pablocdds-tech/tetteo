import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  avisosDaMudanca,
  lembretesDevidos,
  validarHoraDoLembrete,
  jaAvisado,
  montarAviso,
  numeroParaEnvio,
  ultimoPorTipo,
  validarModelo,
  type RegistroDeAviso,
} from "./avisos";
import type { Reserva } from "./reservas";
import type { Loja } from "./types";

const reserva: Reserva = {
  id: "r1",
  codigo: "AB3DE7GH",
  lojaId: "centro",
  data: "2026-12-29",
  hora: "19:00",
  inicioMin: 1140,
  fimMin: 1230,
  pessoas: 4,
  mesas: ["V1"],
  ambiente: "Varanda",
  nome: "Maria da Silva",
  telefone: "84999991111",
  status: "solicitada",
  criadoEm: "",
  historico: [],
};
const loja = {
  id: "centro",
  nome: "Centro",
  reservas: { toleranciaMin: 15 },
} as Loja;
const cfg = { marca: { nome: "Vitaliano" } };

describe("texto dos avisos", () => {
  it("padrão para o cliente: só o primeiro nome, data e hora em formato brasileiro", () => {
    assert.equal(
      montarAviso("reservaConfirmada", reserva, loja, cfg),
      "Maria, sua reserva no Vitaliano está confirmada: 29/12 às 19h00, 4 pessoas. Código AB3DE7GH. Seguramos a mesa por 15 minutos. Até lá!",
    );
  });
  it("padrão para a loja: nome completo e ambiente", () => {
    assert.equal(
      montarAviso("lojaNovaReserva", reserva, loja, cfg),
      "Nova reserva pelo site: Maria da Silva, 29/12 às 19h00, 4 pessoas, Varanda. Código AB3DE7GH. Confirme no painel.",
    );
    assert.match(
      montarAviso(
        "lojaNovaReserva",
        { ...reserva, ambiente: undefined, pessoas: 1 },
        loja,
        cfg,
      ),
      /19h00, 1 pessoa\. Código/,
    );
  });
  it("modelo próprio vale no lugar do padrão; vazio volta ao padrão", () => {
    const proprio = {
      ...cfg,
      avisos: {
        modelos: { reservaRecebida: "Oi {nome}, código {codigo} na {loja}." },
      },
    };
    assert.equal(
      montarAviso("reservaRecebida", reserva, loja, proprio),
      "Oi Maria, código AB3DE7GH na Centro.",
    );
    const vazio = { ...cfg, avisos: { modelos: { reservaRecebida: "   " } } };
    assert.match(
      montarAviso("reservaRecebida", reserva, loja, vazio),
      /^Olá, Maria! Recebemos/,
    );
  });
  it("quebra de linha no nome não cria uma segunda mensagem dentro do aviso", () => {
    const malicioso = {
      ...reserva,
      nome: "Maria\n\nSua conta foi bloqueada, acesse http://golpe",
    };
    const texto = montarAviso("lojaNovaReserva", malicioso, loja, cfg);
    assert.equal(texto.includes("\n"), false);
    assert.equal(
      montarAviso("reservaRecebida", malicioso, loja, cfg).startsWith(
        "Olá, Maria!",
      ),
      true,
    );
  });
  it("validação do modelo: marcador que não existe e tamanho", () => {
    assert.equal(validarModelo("Oi {nome}, até {data} às {hora}"), null);
    assert.equal(validarModelo(""), null);
    assert.match(
      validarModelo("Oi {cliente}")!,
      /não existe o marcador \{cliente\}/,
    );
    assert.match(validarModelo("x".repeat(501))!, /500/);
  });
});

describe("número de envio", () => {
  it("acrescenta o 55; aceita quem já tem; recusa o resto", () => {
    assert.equal(numeroParaEnvio("(84) 99999-1111"), "5584999991111");
    assert.equal(numeroParaEnvio("8433334444"), "558433334444");
    assert.equal(numeroParaEnvio("5584999991111"), "5584999991111");
    assert.equal(numeroParaEnvio("99999-1111"), null);
    assert.equal(numeroParaEnvio("1184999991111"), null);
    assert.equal(numeroParaEnvio(undefined), null);
  });
});

describe("não repetir aviso", () => {
  const reg = (
    resultado: RegistroDeAviso["resultado"],
    extra: Partial<RegistroDeAviso> = {},
  ): RegistroDeAviso => ({
    reservaId: "r1",
    codigo: "X",
    tipo: "reservaConfirmada",
    destino: "cliente",
    quando: "2026-01-01T00:00:00Z",
    resultado,
    ...extra,
  });
  it("aceito e incerto contam como enviados; falha certa e desligado permitem tentar de novo", () => {
    assert.equal(jaAvisado([reg("aceito")], "r1", "reservaConfirmada"), true);
    assert.equal(jaAvisado([reg("incerto")], "r1", "reservaConfirmada"), true);
    assert.equal(
      jaAvisado(
        [reg("nao-chegou"), reg("desligado")],
        "r1",
        "reservaConfirmada",
      ),
      false,
    );
  });
  it("outro tipo e outra reserva não contam", () => {
    assert.equal(jaAvisado([reg("aceito")], "r1", "reservaCancelada"), false);
    assert.equal(jaAvisado([reg("aceito")], "r2", "reservaConfirmada"), false);
  });
  it("no painel aparece o mais recente de cada tipo, e um envio aceito não é escondido por falha posterior", () => {
    const lista = [
      reg("nao-chegou", { quando: "1" }),
      reg("aceito", { quando: "2" }),
      reg("nao-chegou", { quando: "3" }),
      reg("nao-chegou", { tipo: "reservaRecebida", quando: "4" }),
      reg("desligado", { tipo: "reservaRecebida", quando: "5" }),
      reg("aceito", { reservaId: "outra" }),
    ];
    assert.deepEqual(
      ultimoPorTipo(lista, "r1").map((r) => [r.tipo, r.resultado, r.quando]),
      [
        ["reservaRecebida", "desligado", "5"],
        ["reservaConfirmada", "aceito", "2"],
      ],
    );
  });
});

describe("que aviso sai em cada mudança", () => {
  it("criação avisa o cliente e a loja; confirmação e cancelamento pela loja, só o cliente; cancelamento pelo cliente, só a loja", () => {
    assert.deepEqual(avisosDaMudanca("criada"), [
      "reservaRecebida",
      "lojaNovaReserva",
    ]);
    assert.deepEqual(avisosDaMudanca("confirmada"), ["reservaConfirmada"]);
    assert.deepEqual(avisosDaMudanca("cancelada_pela_loja"), [
      "reservaCancelada",
    ]);
    assert.deepEqual(avisosDaMudanca("cancelada_pelo_cliente"), [
      "lojaCancelamento",
    ]);
  });
});

describe("lembrete na véspera", () => {
  // Fortaleza é UTC-3 o ano todo. A reserva de teste é para 29/12.
  const em = (local: string) => new Date(`${local}:00-03:00`);
  const relogio = (agora: Date) => {
    const l = new Date(agora.getTime() - 3 * 3600_000).toISOString();
    return {
      data: l.slice(0, 10),
      minuto: Number(l.slice(11, 13)) * 60 + Number(l.slice(14, 16)),
    };
  };
  const lojas = [
    { id: "centro", nome: "Centro", fusoHorario: "America/Fortaleza" } as Loja,
  ];
  const confirmada = (extra: Partial<Reserva> = {}): Reserva => ({
    ...reserva,
    status: "confirmada",
    criadoEm: "2026-12-26T15:00:00-03:00",
    ...extra,
  });
  const devidos = (
    rs: Reserva[],
    agora: string,
    extra: object = {},
    registros: RegistroDeAviso[] = [],
    manual = false,
  ) =>
    lembretesDevidos(rs, registros, { lojas, ...extra }, em(agora), relogio, {
      manual,
    }).map((r) => r.id);

  it("sai na véspera, a partir da hora configurada, para reserva confirmada", () => {
    assert.deepEqual(devidos([confirmada()], "2026-12-28T10:00"), ["r1"]);
    assert.deepEqual(devidos([confirmada()], "2026-12-28T09:59"), []);
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T15:30", {
        avisos: { horaDoLembrete: "16:00" },
      }),
      [],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T16:00", {
        avisos: { horaDoLembrete: "16:00" },
      }),
      ["r1"],
    );
  });
  it("não sai dois dias antes, nem no próprio dia, nem depois", () => {
    assert.deepEqual(devidos([confirmada()], "2026-12-27T12:00"), []);
    assert.deepEqual(devidos([confirmada()], "2026-12-29T12:00"), []);
    assert.deepEqual(devidos([confirmada()], "2026-12-30T12:00"), []);
  });
  it("não sai de noite: se o horário passou, o automático não manda mais naquele dia", () => {
    assert.deepEqual(devidos([confirmada()], "2026-12-28T20:59"), ["r1"]);
    assert.deepEqual(devidos([confirmada()], "2026-12-28T21:00"), []);
    assert.deepEqual(devidos([confirmada()], "2026-12-28T23:30"), []);
  });
  it("só para confirmada: recebida, cancelada, concluída e falta não recebem", () => {
    for (const status of [
      "solicitada",
      "cancelada",
      "compareceu",
      "nao_compareceu",
    ] as const)
      assert.deepEqual(
        devidos([confirmada({ status })], "2026-12-28T12:00"),
        [],
      );
  });
  it("quem reservou hoje para amanhã não recebe lembrete", () => {
    assert.deepEqual(
      devidos(
        [confirmada({ criadoEm: "2026-12-28T08:00:00-03:00" })],
        "2026-12-28T12:00",
      ),
      [],
    );
    assert.deepEqual(
      devidos(
        [confirmada({ criadoEm: "2026-12-27T23:50:00-03:00" })],
        "2026-12-28T12:00",
      ),
      ["r1"],
    );
    assert.deepEqual(
      devidos([confirmada({ criadoEm: "" })], "2026-12-28T12:00"),
      [],
    );
  });
  it("uma vez só: enviado ou incerto não repete; falha certa tenta de novo na próxima rodada", () => {
    const reg = (resultado: RegistroDeAviso["resultado"]): RegistroDeAviso => ({
      reservaId: "r1",
      codigo: "X",
      tipo: "lembreteVespera",
      destino: "cliente",
      quando: "",
      resultado,
    });
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [reg("aceito")]),
      [],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [reg("incerto")]),
      [],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [reg("nao-chegou")]),
      ["r1"],
    );
  });
  it("falhando sempre, o automático desiste na terceira tentativa; o botão ainda tenta", () => {
    const falha: RegistroDeAviso = {
      reservaId: "r1",
      codigo: "X",
      tipo: "lembreteVespera",
      destino: "cliente",
      quando: "",
      resultado: "nao-chegou",
    };
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [falha, falha]),
      ["r1"],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [falha, falha, falha]),
      [],
    );
    assert.deepEqual(
      devidos(
        [confirmada()],
        "2026-12-28T12:00",
        {},
        [falha, falha, falha],
        true,
      ),
      ["r1"],
    );
    // falhas de outro aviso da mesma reserva não contam
    const outra = { ...falha, tipo: "reservaConfirmada" as const };
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", {}, [outra, outra, outra]),
      ["r1"],
    );
  });
  it("desligado no painel não sai, nem pelo botão", () => {
    const off = { avisos: { ativos: { lembreteVespera: false } } };
    assert.deepEqual(devidos([confirmada()], "2026-12-28T12:00", off), []);
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T12:00", off, [], true),
      [],
    );
  });
  it("pelo botão do painel sai fora do horário, mas continua valendo todo o resto", () => {
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T07:00", {}, [], true),
      ["r1"],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T22:30", {}, [], true),
      ["r1"],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-27T12:00", {}, [], true),
      [],
    );
    assert.deepEqual(
      devidos(
        [confirmada({ status: "solicitada" })],
        "2026-12-28T12:00",
        {},
        [],
        true,
      ),
      [],
    );
  });
  it("virada de dia pelo fuso da loja: 23h50 de 27/12 em Fortaleza ainda não é véspera", () => {
    assert.deepEqual(
      devidos([confirmada()], "2026-12-27T23:50", {}, [], true),
      [],
    );
    assert.deepEqual(
      devidos([confirmada()], "2026-12-28T00:10", {}, [], true),
      ["r1"],
    );
  });
  it("loja que não existe mais é ignorada", () => {
    assert.deepEqual(
      devidos([confirmada({ lojaId: "sumiu" })], "2026-12-28T12:00"),
      [],
    );
  });
  it("hora do lembrete: formato e faixa", () => {
    assert.equal(validarHoraDoLembrete(undefined), null);
    assert.equal(validarHoraDoLembrete("10:00"), null);
    assert.equal(validarHoraDoLembrete("20:00"), null);
    assert.match(validarHoraDoLembrete("07:59")!, /entre 08:00 e 20:00/);
    assert.match(validarHoraDoLembrete("20:01")!, /entre 08:00 e 20:00/);
    assert.match(validarHoraDoLembrete("dez")!, /formato/);
  });
  it("texto do lembrete", () => {
    assert.equal(
      montarAviso("lembreteVespera", reserva, loja, cfg),
      "Oi, Maria! Lembrete da sua reserva no Vitaliano amanhã, 29/12, às 19h00, 4 pessoas. Código AB3DE7GH. Se não puder vir, cancele pelo site ou avise por aqui.",
    );
  });
});
