import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cardapioDeExemplo,
  dadosDeExemplo,
  MERCHANT_DE_EXEMPLO,
} from "./amostras";
import { semanaEmUtc } from "./horarios";
import { esquemaDadosLojaOd } from "./loja";
import { montarMerchant, type MerchantOd } from "./merchant";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const agora = new Date("2026-12-31T12:00:00Z");
const urlDaFoto = (arquivo: string) =>
  `https://tetteo.example.test/api/opendelivery/c/foto/${arquivo}`;
const montar = (
  mudar: (c: ReturnType<typeof cardapioDeExemplo>) => void = () => undefined,
  extras: Partial<Parameters<typeof montarMerchant>[0]> = {},
) => {
  const cardapio = cardapioDeExemplo();
  mudar(cardapio);
  return montarMerchant({
    merchantId: MERCHANT_DE_EXEMPLO,
    documento: "11.222.333/0001-81",
    dados: dadosDeExemplo,
    cardapio,
    urlDaFoto,
    agora,
    ...extras,
  });
};
const pronto = (resultado: ReturnType<typeof montar>): MerchantOd => {
  assert.ok(resultado.ok, JSON.stringify(resultado));
  return resultado.merchant;
};
function semNulo(valor: unknown, caminho = "merchant"): void {
  assert.notEqual(valor, null, `${caminho} é nulo`);
  assert.notEqual(valor, undefined, `${caminho} é indefinido`);
  if (Array.isArray(valor))
    valor.forEach((v, i) => semNulo(v, `${caminho}[${i}]`));
  else if (typeof valor === "object")
    for (const [chave, v] of Object.entries(valor as object))
      semNulo(v, `${caminho}.${chave}`);
  else if (typeof valor === "number")
    assert.ok(Number.isFinite(valor), `${caminho} não é número finito`);
}

test("cardápio sai completo, sem nulo e com identificadores estáveis", () => {
  const m = pronto(montar());
  semNulo(m);
  assert.equal(m.id, MERCHANT_DE_EXEMPLO);
  assert.equal(m.TTL, 600);
  assert.equal(m.lastUpdate, "2026-12-30T15:00:00.000Z");
  assert.equal(m.status, "AVAILABLE");
  assert.equal(m.basicInfo.document, "11222333000181");
  assert.deepEqual(m.basicInfo.minOrderValue, { value: 20, currency: "BRL" });
  assert.equal(m.basicInfo.averageTicket, 85);
  assert.equal(m.basicInfo.contactPhones.whatsappNumber, "11999990000");
  assert.equal(m.basicInfo.address.complement, "");
  assert.equal(m.basicInfo.logoImage.URL, urlDaFoto("logo-ficticio"));
  assert.deepEqual(
    m.services.map((s) => s.serviceType),
    ["DELIVERY", "TAKEOUT"],
  );
  const ids = [
    ...m.services.flatMap((s) => [s.id, s.menuId, s.serviceHours.id]),
    ...m.menus.flatMap((x) => [x.id, ...x.categoryId]),
    ...m.categories.flatMap((c) => [c.id, ...c.itemOfferId]),
    ...m.itemOffers.flatMap((o) => [
      o.id,
      o.itemId,
      ...(o.optionGroupsId ?? []),
    ]),
    ...m.items.map((i) => i.id),
    ...m.optionGroups.flatMap((g) => [
      g.id,
      ...g.options.flatMap((o) => [o.id, o.itemId]),
    ]),
  ];
  for (const id of ids) assert.match(id, UUID);
  assert.deepEqual(pronto(montar()), m);

  // Toda referência aponta para algo que existe no documento.
  const existe = (lista: { id: string }[]) => new Set(lista.map((x) => x.id));
  const itens = existe(m.items);
  const ofertas = existe(m.itemOffers);
  const grupos = existe(m.optionGroups);
  const categorias = existe(m.categories);
  assert.ok(m.menus[0].categoryId.every((id) => categorias.has(id)));
  assert.ok(m.services.every((s) => s.menuId === m.menus[0].id));
  for (const c of m.categories)
    assert.ok(c.itemOfferId.every((id) => ofertas.has(id)));
  for (const o of m.itemOffers) {
    assert.ok(itens.has(o.itemId));
    assert.ok((o.optionGroupsId ?? []).every((id) => grupos.has(id)));
  }
  for (const g of m.optionGroups)
    assert.ok(g.options.every((o) => itens.has(o.itemId)));
  for (const lista of [m.items, m.itemOffers, m.optionGroups, m.categories])
    assert.equal(existe(lista).size, lista.length);
});

test("produto, grupo e opção: código interno, preço em reais, média e soma", () => {
  const m = pronto(montar());
  assert.deepEqual(
    m.categories.map((c) => [c.name, c.externalCode, c.index]),
    [
      ["Pizzas", "Pizzas", 0],
      ["Bebidas", "Bebidas", 1],
    ],
  );
  const codigo = (id: string) => m.items.find((i) => i.id === id)?.externalCode;
  const pizza = m.itemOffers.find((o) => codigo(o.itemId) === "prod-pizza");
  assert.ok(pizza);
  assert.deepEqual(pizza.price, {
    value: 0,
    originalValue: 0,
    currency: "BRL",
  });
  assert.equal(pizza.optionGroupsId?.length, 2);
  const [sabores, borda] = m.optionGroups;
  assert.deepEqual(
    [sabores.externalCode, sabores.priceMethod, sabores.minPermitted],
    ["grupo-sabores", "AVG", 1],
  );
  assert.equal(sabores.maxPermitted, 2);
  assert.deepEqual(
    [borda.externalCode, borda.priceMethod, borda.minPermitted],
    ["grupo-borda", "SUM", 0],
  );
  const marguerita = sabores.options[0];
  assert.equal(codigo(marguerita.itemId), "opc-marguerita");
  assert.equal(marguerita.maxPermitted, 1);
  assert.deepEqual(marguerita.price, {
    value: 59.9,
    originalValue: 59.9,
    currency: "BRL",
  });
  assert.equal(marguerita.status, "AVAILABLE");

  // Em falta: opção e produto saem indisponíveis, não somem.
  const calabresa = sabores.options[1];
  assert.equal(calabresa.status, "UNAVAILABLE");
  assert.equal(
    m.items.find((i) => i.id === calabresa.itemId)?.status,
    "UNAVAILABLE",
  );
  const refri = m.itemOffers.find((o) => codigo(o.itemId) === "prod-refri");
  assert.equal(refri?.status, "UNAVAILABLE");
  assert.equal(refri?.optionGroupsId, undefined);
  assert.deepEqual(refri?.price, {
    value: 7,
    originalValue: 7,
    currency: "BRL",
  });
  // Foto só quando existe; produto sem foto não leva o campo.
  const itemPizza = m.items.find((i) => i.externalCode === "prod-pizza");
  assert.equal(itemPizza?.image?.URL, urlDaFoto("foto-pizza"));
  assert.ok(
    !("image" in (m.items.find((i) => i.externalCode === "prod-refri") ?? {})),
  );
  assert.ok(m.items.every((i) => i.unit === "UN"));
});

test("loja pausada e modalidades", () => {
  const pausada = pronto(montar((c) => (c.loja.pausada = true)));
  assert.equal(pausada.status, "UNAVAILABLE");
  assert.ok(pausada.services.every((s) => s.status === "UNAVAILABLE"));
  const soRetirada = pronto(montar((c) => (c.loja.aceitaEntrega = false)));
  assert.deepEqual(
    soRetirada.services.map((s) => s.serviceType),
    ["TAKEOUT"],
  );
  const semZap = pronto(montar((c) => (c.loja.whatsapp = "")));
  assert.ok(!("whatsappNumber" in semZap.basicInfo.contactPhones));
  const semTicket = pronto(
    montar(undefined, {
      dados: { ...dadosDeExemplo, ticketMedioCentavos: undefined },
    }),
  );
  assert.ok(!("averageTicket" in semTicket.basicInfo));
});

test("falta de dado obrigatório devolve a lista do que falta", () => {
  const faltas = (resultado: ReturnType<typeof montar>) => {
    assert.equal(resultado.ok, false);
    return resultado.ok ? [] : resultado.faltas;
  };
  assert.match(faltas(montar(undefined, { documento: "123" }))[0], /CNPJ/);
  assert.match(faltas(montar(undefined, { documento: null }))[0], /CNPJ/);
  assert.match(
    faltas(montar(undefined, { dados: null }))[0],
    /ainda não foram preenchidos/,
  );
  assert.match(
    faltas(
      montar(undefined, {
        dados: {
          ...dadosDeExemplo,
          endereco: { ...dadosDeExemplo.endereco, cep: "1" },
        },
      }),
    )[0],
    /endereço/,
  );
  assert.match(faltas(montar((c) => (c.loja.logo = null)))[0], /logo/);
  assert.match(
    faltas(
      montar((c) => {
        c.loja.aceitaEntrega = false;
        c.loja.aceitaRetirada = false;
      }),
    )[0],
    /entrega nem retirada/,
  );
  assert.match(faltas(montar((c) => (c.categorias = [])))[0], /Nenhum produto/);
  assert.match(
    faltas(
      montar((c) => c.loja.horarios.forEach((d) => (d.aberto = false))),
    )[0],
    /horário/,
  );
  assert.match(
    faltas(montar((c) => (c.loja.fusoHorario = "Lugar/Nenhum")))[0],
    /fuso/,
  );
  assert.equal(
    faltas(montar((c) => (c.loja.logo = null), { documento: "", dados: null }))
      .length,
    3,
  );
  // O esquema é estrito: campo a mais na tela é erro, não é guardado.
  assert.equal(
    esquemaDadosLojaOd.safeParse({ ...dadosDeExemplo, extra: 1 }).success,
    false,
  );
});

test("horários em UTC, inclusive quando a loja fecha depois da meia-noite", () => {
  const semana = pronto(montar()).services[0].serviceHours.weekHours;
  // São Paulo está 3 h atrás do UTC: 18:00–23:00 vira 21:00–02:00 do dia seguinte.
  assert.deepEqual(semana, [
    {
      // Sexta e sábado fecham às 02:00 locais, 05:00 UTC do dia seguinte.
      dayOfWeek: ["SUNDAY", "SATURDAY"],
      timePeriods: { startTime: "00:00:00Z", endTime: "05:00:00Z" },
    },
    {
      // Abre às 18:00 locais, de segunda a sábado: 21:00 UTC até o fim do dia.
      dayOfWeek: [
        "MONDAY",
        "TUESDAY",
        "WEDNESDAY",
        "THURSDAY",
        "FRIDAY",
        "SATURDAY",
      ],
      timePeriods: { startTime: "21:00:00Z", endTime: "23:59:59Z" },
    },
    {
      // Segunda a quinta fecham às 23:00 locais: 02:00 UTC do dia seguinte.
      dayOfWeek: ["TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
      timePeriods: { startTime: "00:00:00Z", endTime: "02:00:00Z" },
    },
  ]);
  const dia = (aberto: boolean, abre = "00:00", fecha = "00:00") => ({
    aberto,
    abre,
    fecha,
  });
  const fechado = Array.from({ length: 7 }, () => dia(false));
  // Fuso à frente do UTC: o começo cai no dia anterior.
  assert.deepEqual(
    semanaEmUtc(
      fechado.map((d, i) => (i === 0 ? dia(true, "01:00", "03:00") : d)),
      "Asia/Tokyo",
      agora,
    ),
    [
      {
        dayOfWeek: ["SATURDAY"],
        timePeriods: { startTime: "16:00:00Z", endTime: "18:00:00Z" },
      },
    ],
  );
  // Sem fuso (UTC), 18:00–02:00 de sábado termina no domingo.
  assert.deepEqual(
    semanaEmUtc(
      fechado.map((d, i) => (i === 6 ? dia(true, "18:00", "02:00") : d)),
      "UTC",
      agora,
    ),
    [
      {
        dayOfWeek: ["SUNDAY"],
        timePeriods: { startTime: "00:00:00Z", endTime: "02:00:00Z" },
      },
      {
        dayOfWeek: ["SATURDAY"],
        timePeriods: { startTime: "18:00:00Z", endTime: "23:59:59Z" },
      },
    ],
  );
  // Abre e fecha na mesma hora: 24 horas.
  assert.deepEqual(
    semanaEmUtc(
      fechado.map((d, i) => (i === 3 ? dia(true, "00:00", "00:00") : d)),
      "UTC",
      agora,
    ),
    [
      {
        dayOfWeek: ["WEDNESDAY"],
        timePeriods: { startTime: "00:00:00Z", endTime: "23:59:59Z" },
      },
    ],
  );
});
