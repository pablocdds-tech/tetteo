import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { apresentarMetricas, type PedidoEvento } from "./metricas";
import {
  anotarEtapas,
  lerRespostaDePedidos,
  medirLoja,
  semBaixasEmSequencia,
} from "./pedidos";

const AGORA = new Date("2026-12-19T23:00:00Z"); // 20h em Fortaleza
const ha = (min: number, seg = 0) =>
  new Date(AGORA.getTime() - min * 60_000 - seg * 1000).toISOString();
const cru = (
  id: number,
  status: string,
  criado: string,
  mudou: string,
  extra: object = {},
) => ({
  id,
  status,
  order_type: "delivery",
  order_timing: "immediate",
  created_at: criado,
  updated_at: mudou,
  ...extra,
});
const dia = { minutoDoDia: 20 * 60, baixaNaEntrega: true };
/** criado, pronto, saiu e entregue, em minutos atrás */
const ped = (
  id: string,
  c: number,
  p?: number,
  s?: number,
  e?: number,
  seg = 0,
): PedidoEvento => ({
  id,
  tipo: "delivery",
  criadoEm: ha(c),
  prontoEm: p == null ? undefined : ha(p),
  saiuEm: s == null ? undefined : ha(s),
  entregueEm: e == null ? undefined : ha(e, seg),
});

describe("leitura dos pedidos do Cardápio Web", () => {
  it("guarda só situação e horários: nenhum dado do cliente", () => {
    const [p] = lerRespostaDePedidos([
      cru(7, "confirmed", ha(10), ha(9), {
        customer: { name: "Fulana", phone: "84999990000" },
        total: 90,
      }),
    ]);
    assert.deepEqual(Object.keys(p).sort(), [
      "agendado",
      "atualizadoEm",
      "criadoEm",
      "id",
      "situacao",
      "tipo",
    ]);
  });
  it("resposta que não é lista dá erro; pedido malformado é pulado", () => {
    assert.throws(() => lerRespostaDePedidos({ error: "x" }));
    assert.equal(
      lerRespostaDePedidos([
        null,
        3,
        { id: "a" },
        cru(1, "ready", "ontem", ha(1)),
        cru(2, "ready", ha(5), ha(1)),
      ]).length,
      1,
    );
  });
  it("cada etapa fica com a hora da primeira vez em que apareceu", () => {
    let g = anotarEtapas(
      [],
      lerRespostaDePedidos([cru(1, "confirmed", ha(40), ha(39))]),
      AGORA,
    );
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(1, "ready", ha(40), ha(25))]),
      AGORA,
    );
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(1, "ready", ha(40), ha(22))]),
      AGORA,
    ); // editado depois
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(1, "released", ha(40), ha(20))]),
      AGORA,
    );
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(1, "delivered", ha(40), ha(8))]),
      AGORA,
    );
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(1, "closed", ha(40), ha(1))]),
      AGORA,
    ); // fechado no fim da noite
    assert.deepEqual(g, [
      {
        id: "1",
        tipo: "delivery",
        agendado: false,
        criadoEm: ha(40),
        aceitoEm: ha(39),
        prontoEm: ha(25),
        saiuEm: ha(20),
        entregueEm: ha(8),
      },
    ]);
  });
  it("lista sem order_timing: pedido comum conta; agendado é reconhecido pela situação e continua agendado", () => {
    const sem = { order_timing: undefined };
    let g = anotarEtapas(
      [],
      lerRespostaDePedidos([
        cru(1, "released", ha(40), ha(20), sem),
        cru(2, "scheduled_confirmed", ha(300), ha(299), sem),
      ]),
      AGORA,
    );
    g = anotarEtapas(
      g,
      lerRespostaDePedidos([cru(2, "closed", ha(300), ha(5), sem)]),
      AGORA,
    );
    assert.deepEqual(
      g.map((p) => [p.id, p.agendado]),
      [
        ["1", false],
        ["2", true],
      ],
    );
  });
  it("cancelado e agendado são marcados; pedido de mais de 36 h é esquecido", () => {
    const g = anotarEtapas(
      [ped("9", 37 * 60)],
      lerRespostaDePedidos([
        cru(1, "canceled", ha(30), ha(5)),
        cru(2, "closed", ha(30), ha(5), { order_timing: "scheduled" }),
      ]),
      AGORA,
    );
    assert.deepEqual(
      g.map((p) => [p.id, !!p.cancelado, p.agendado]),
      [
        ["1", true, false],
        ["2", false, true],
      ],
    );
  });
});

describe("tempos medidos", () => {
  const tres = [
    ped("1", 40, 28, 24, 2),
    ped("2", 45, 33, 29, 10),
    ped("3", 50, 38, 34, 15),
  ];
  it("última hora: cozinha, entrega e na sua casa", () => {
    const m = medirLoja(tres, AGORA, dia);
    assert.deepEqual(
      [m.janela, m.cozinhaMin, m.entregaMin, m.casaMin, m.natureza],
      ["hora", 12, 20, 36, "medido"],
    );
  });
  it("sem a confirmação da baixa, entrega e casa não saem; cozinha sai", () => {
    const m = medirLoja(tres, AGORA, { ...dia, baixaNaEntrega: false });
    assert.deepEqual(
      [m.mostrar, m.cozinhaMin, m.entregaMin, m.casaMin],
      [true, 12, undefined, undefined],
    );
  });
  it("baixas coladas (até 15 s) são descartadas, as separadas ficam", () => {
    const l = semBaixasEmSequencia([
      ped("a", 60, 40, 30, 10),
      ped("b", 50, 40, 30, 10, 12),
      ped("c", 45, 30, 20, 10, 40),
    ]);
    assert.deepEqual(
      l.map((p) => !!p.entregueEm),
      [false, false, true],
    );
  });
  it("pedido cancelado não derruba a baixa válida que está perto dele", () => {
    const l = semBaixasEmSequencia([
      ped("a", 60, 40, 30, 10),
      { ...ped("b", 50, 40, 30, 10, 5), cancelado: true },
    ]);
    assert.ok(l[0].entregueEm);
  });
  it("loja que só dá a baixa final: mostra só o tempo até a casa", () => {
    const m = medirLoja(
      [
        ped("1", 50, undefined, undefined, 12),
        ped("2", 55, undefined, undefined, 20),
        ped("3", 60, undefined, undefined, 25),
      ],
      AGORA,
      dia,
    );
    assert.deepEqual(
      [m.cozinhaMin, m.casaMin, m.ultimoMin],
      [undefined, 36, undefined],
    );
    const v = apresentarMetricas(m, true);
    assert.deepEqual([v.faixa, v.faixaValor], ["Na sua casa em", "~36 min"]);
    assert.deepEqual(
      v.quadro!.colunas.map((c) => c.rotulo),
      ["Na sua casa"],
    );
  });
  it("sem 'pronto', a saída vale como limite da cozinha", () => {
    const m = medirLoja(
      [
        ped("1", 50, undefined, 30),
        ped("2", 45, undefined, 25),
        ped("3", 40, undefined, 20),
      ],
      AGORA,
      dia,
    );
    assert.equal(m.cozinhaMin, 20);
  });
  it("pouco movimento na hora: usa a média do dia e diz isso", () => {
    const m = medirLoja(
      [
        ped("1", 60, 45, 40, 20),
        ped("2", 130, 115, 110, 90),
        ped("3", 150, 135, 130, 110),
      ],
      AGORA,
      dia,
    );
    assert.deepEqual([m.janela, m.cozinhaMin, m.casaMin], ["dia", 15, 40]);
    assert.equal(apresentarMetricas(m, true).quadro!.legenda, "média de hoje");
  });
  it("menos de 3 pedidos, ou nada há mais de 90 min: não mostra", () => {
    assert.equal(medirLoja(tres.slice(1), AGORA, dia).mostrar, false);
    assert.equal(
      medirLoja(
        [
          ped("1", 150, 120, 118, 100),
          ped("2", 160, 130, 128, 105),
          ped("3", 170, 140, 138, 110),
        ],
        AGORA,
        dia,
      ).mostrar,
      false,
    );
  });
  it("retirada, cancelado e agendado não contam", () => {
    const m = medirLoja(
      [
        tres[0],
        tres[1],
        { ...tres[2], tipo: "retirada" },
        { ...ped("4", 60, 20, 10, 5), cancelado: true },
        { ...ped("5", 60, 20, 10, 4), agendado: true },
      ],
      AGORA,
      dia,
    );
    assert.equal(m.mostrar, false);
  });
});
