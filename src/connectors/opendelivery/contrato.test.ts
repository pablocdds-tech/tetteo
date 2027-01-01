import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cardapioDeExemplo,
  dadosDeExemplo,
  MERCHANT_DE_EXEMPLO,
} from "./amostras";
import { CODIGOS_DE_CANCELAMENTO_OD } from "./andamento";
import { CATEGORIAS_LOJA_OD } from "./loja";
import { montarMerchant } from "./merchant";

/**
 * O CARDÁPIO CONTRA O CONTRATO OFICIAL (Open Delivery 1.7.1).
 *
 * O arquivo OpenAPI não mora no repositório. As listas abaixo foram copiadas
 * de `components.schemas` dele: campos obrigatórios, campos que existem e o
 * formato de cada um. Campo fora da lista é erro — o Tetteo não inventa campo.
 */

type Conferir = (valor: unknown, caminho: string) => void;
type Esquema = { obrigatorios: string[]; campos: Record<string, Conferir> };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const texto =
  (max?: number, padrao?: RegExp): Conferir =>
  (v, c) => {
    assert.equal(typeof v, "string", `${c} deveria ser texto`);
    if (max) assert.ok((v as string).length <= max, `${c} passa de ${max}`);
    if (padrao) assert.match(v as string, padrao, c);
  };
const uuid = texto(undefined, UUID);
const numero: Conferir = (v, c) =>
  assert.ok(
    typeof v === "number" && Number.isFinite(v),
    `${c} deveria ser número`,
  );
const inteiro: Conferir = (v, c) =>
  assert.ok(Number.isInteger(v), `${c} deveria ser inteiro`);
const um =
  (...valores: string[]): Conferir =>
  (v, c) =>
    assert.ok(valores.includes(v as string), `${c}: ${String(v)} fora do enum`);
const lista =
  (item: Conferir): Conferir =>
  (v, c) => {
    assert.ok(Array.isArray(v), `${c} deveria ser lista`);
    (v as unknown[]).forEach((x, i) => item(x, `${c}[${i}]`));
  };
const objeto =
  (esquema: Esquema): Conferir =>
  (v, c) => {
    assert.ok(
      v && typeof v === "object" && !Array.isArray(v),
      `${c} deveria ser objeto`,
    );
    const registro = v as Record<string, unknown>;
    for (const campo of esquema.obrigatorios)
      assert.ok(campo in registro, `${c}.${campo} é obrigatório`);
    for (const [campo, valor] of Object.entries(registro)) {
      assert.ok(
        campo in esquema.campos,
        `${c}.${campo} não existe no contrato`,
      );
      assert.ok(valor !== null && valor !== undefined, `${c}.${campo} é nulo`);
      esquema.campos[campo](valor, `${c}.${campo}`);
    }
  };
const situacao = um("AVAILABLE", "UNAVAILABLE");
const moeda = texto(undefined, /^[A-Z]{3}$/);
const hora = texto(undefined, /^([01]\d|2[0-3]):[0-5]\d:[0-5]\dZ$/);
const endereco = texto(undefined, /^https:\/\/\S+$/);

const Price: Esquema = {
  obrigatorios: ["value", "currency"],
  campos: { value: numero, currency: moeda },
};
const ItemPrice: Esquema = {
  obrigatorios: ["value", "originalValue", "currency"],
  campos: { value: numero, originalValue: numero, currency: moeda },
};
const Image: Esquema = {
  obrigatorios: ["URL"],
  campos: { URL: endereco, "CRC-32": texto() },
};
const ContactPhones: Esquema = {
  obrigatorios: ["commercialNumber"],
  campos: { commercialNumber: texto(), whatsappNumber: texto() },
};
const Address: Esquema = {
  obrigatorios: [
    "country",
    "state",
    "city",
    "district",
    "street",
    "number",
    "postalCode",
    "complement",
    "latitude",
    "longitude",
  ],
  campos: {
    country: texto(undefined, /^[A-Z]{2}$/),
    state: texto(),
    city: texto(),
    district: texto(),
    street: texto(),
    number: texto(),
    postalCode: texto(),
    complement: texto(),
    reference: texto(),
    latitude: numero,
    longitude: numero,
  },
};
const BasicInfo: Esquema = {
  obrigatorios: [
    "name",
    "document",
    "corporateName",
    "description",
    "averagePreparationTime",
    "minOrderValue",
    "merchantType",
    "merchantCategories",
    "address",
    "contactEmails",
    "contactPhones",
    "logoImage",
  ],
  campos: {
    name: texto(500),
    document: texto(undefined, /^\d{14}$/),
    corporateName: texto(500),
    description: texto(),
    averageTicket: numero,
    averagePreparationTime: numero,
    minOrderValue: objeto(Price),
    merchantType: um("RESTAURANT"),
    merchantCategories: lista(um(...CATEGORIAS_LOJA_OD)),
    address: objeto(Address),
    contactEmails: lista(texto()),
    contactPhones: objeto(ContactPhones),
    logoImage: objeto(Image),
    bannerImage: objeto(Image),
    createdAt: texto(),
    acceptedCards: lista(texto()),
  },
};
const TimePeriods: Esquema = {
  obrigatorios: ["startTime", "endTime"],
  campos: { startTime: hora, endTime: hora },
};
const Hours: Esquema = {
  obrigatorios: ["dayOfWeek", "timePeriods"],
  campos: {
    dayOfWeek: lista(
      um(
        "MONDAY",
        "TUESDAY",
        "WEDNESDAY",
        "THURSDAY",
        "FRIDAY",
        "SATURDAY",
        "SUNDAY",
      ),
    ),
    timePeriods: objeto(TimePeriods),
  },
};
const ServiceHours: Esquema = {
  obrigatorios: ["id", "weekHours"],
  campos: {
    id: uuid,
    weekHours: lista(objeto(Hours)),
    holidayHours: lista(() => undefined),
  },
};
const Service: Esquema = {
  obrigatorios: ["id", "status", "serviceType", "menuId", "serviceHours"],
  campos: {
    id: uuid,
    status: situacao,
    serviceType: um("DELIVERY", "TAKEOUT", "INDOOR"),
    serviceTiming: () => undefined,
    servicePriority: () => undefined,
    menuId: uuid,
    targetAppId: uuid,
    serviceArea: () => undefined,
    serviceHours: objeto(ServiceHours),
  },
};
const Menu: Esquema = {
  obrigatorios: ["id", "name", "externalCode", "categoryId"],
  campos: {
    id: uuid,
    name: texto(500),
    externalCode: texto(),
    disclaimer: texto(),
    disclaimerURL: texto(),
    categoryId: lista(uuid),
  },
};
const Category: Esquema = {
  obrigatorios: ["id", "index", "name", "externalCode", "status"],
  campos: {
    id: uuid,
    index: inteiro,
    name: texto(150),
    image: objeto(Image),
    externalCode: texto(),
    status: situacao,
    availabilityId: lista(uuid),
    itemOfferId: lista(uuid),
  },
};
const ItemOffer: Esquema = {
  obrigatorios: ["id", "itemId", "index", "price"],
  campos: {
    id: uuid,
    itemId: texto(),
    index: inteiro,
    status: situacao,
    price: objeto(ItemPrice),
    availabilityId: lista(uuid),
    optionGroupsId: lista(uuid),
  },
};
const Item: Esquema = {
  obrigatorios: ["id", "name", "description", "externalCode", "unit"],
  campos: {
    id: uuid,
    name: texto(150),
    description: texto(),
    externalCode: texto(),
    status: situacao,
    image: objeto(Image),
    images: lista(() => undefined),
    nutritionalInfo: () => undefined,
    serving: inteiro,
    unit: um("UN", "KG", "L", "OZ", "LB", "GAL"),
    ean: texto(),
  },
};
const Option: Esquema = {
  obrigatorios: ["id"],
  campos: {
    id: uuid,
    itemId: texto(),
    index: inteiro,
    status: situacao,
    price: objeto(ItemPrice),
    maxPermitted: inteiro,
  },
};
const OptionGroup: Esquema = {
  obrigatorios: [
    "id",
    "index",
    "name",
    "externalCode",
    "status",
    "minPermitted",
    "maxPermitted",
  ],
  campos: {
    id: uuid,
    index: inteiro,
    name: texto(150),
    externalCode: texto(),
    status: situacao,
    minPermitted: inteiro,
    maxPermitted: inteiro,
    priceMethod: um("SUM", "MAX", "AVG"),
    options: lista(objeto(Option)),
  },
};
const Merchant: Esquema = {
  obrigatorios: [
    "lastUpdate",
    "TTL",
    "id",
    "status",
    "basicInfo",
    "services",
    "items",
    "menus",
    "categories",
    "itemOffers",
  ],
  campos: {
    lastUpdate: texto(undefined, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/),
    TTL: inteiro,
    id: (v, c) => {
      texto(100)(v, c);
      assert.ok((v as string).length >= 36, `${c} tem menos de 36`);
    },
    status: situacao,
    basicInfo: objeto(BasicInfo),
    services: lista(objeto(Service)),
    menus: lista(objeto(Menu)),
    categories: lista(objeto(Category)),
    itemOffers: lista(objeto(ItemOffer)),
    items: lista(objeto(Item)),
    optionGroups: lista(objeto(OptionGroup)),
    availabilities: lista(() => undefined),
  },
};

const montar = (mudar: (c: ReturnType<typeof cardapioDeExemplo>) => void) => {
  const cardapio = cardapioDeExemplo();
  mudar(cardapio);
  const resultado = montarMerchant({
    merchantId: MERCHANT_DE_EXEMPLO,
    documento: "11222333000181",
    dados: dadosDeExemplo,
    cardapio,
    urlDaFoto: (arquivo) =>
      `https://tetteo.example.test/api/opendelivery/c/foto/${encodeURIComponent(arquivo)}`,
    agora: new Date("2026-12-31T12:00:00Z"),
  });
  assert.ok(resultado.ok, JSON.stringify(resultado));
  // Confere o que vai pelo fio, não o objeto em memória.
  return JSON.parse(JSON.stringify(resultado.merchant)) as unknown;
};

test("o cardápio publicado obedece ao schema Merchant do contrato", () => {
  const variacoes: ((c: ReturnType<typeof cardapioDeExemplo>) => void)[] = [
    () => undefined,
    (c) => (c.loja.pausada = true),
    (c) => (c.loja.aceitaRetirada = false),
    (c) => (c.loja.whatsapp = ""),
    (c) => (c.loja.minimoCentavos = 0),
    (c) => c.categorias.reverse(),
    (c) => (c.categorias[0].produtos[0].grupos = []),
    (c) => (c.categorias[0].nome = "x".repeat(400)),
  ];
  for (const variacao of variacoes)
    objeto(Merchant)(montar(variacao), "Merchant");
});

test("o conferidor pega campo faltando, nulo ou inventado", () => {
  const base = montar(() => undefined) as Record<string, unknown>;
  const conferir = objeto(Merchant);
  assert.throws(() => conferir({ ...base, TTL: undefined }, "Merchant"));
  assert.throws(() => conferir({ ...base, services: null }, "Merchant"));
  assert.throws(() => conferir({ ...base, inventado: 1 }, "Merchant"));
  const { basicInfo, ...semLoja } = base;
  assert.ok(basicInfo);
  assert.throws(() => conferir(semLoja, "Merchant"), /basicInfo é obrigatório/);
});

test("códigos usados nas ações existem no contrato", () => {
  // `RequestCancelled.code` e `RequestDenied.code`, copiados do contrato.
  assert.deepEqual([...CODIGOS_DE_CANCELAMENTO_OD].sort(), [
    "BLOCKED_CUSTOMER",
    "DELIVERY_PROBLEM",
    "DUPLICATE_APPLICATION",
    "INTERNAL_DIFFICULTIES_OF_THE_RESTAURANT",
    "ORDER_OUTSIDE_THE_DELIVERY_AREA",
    "OUTDATED_MENU",
    "OUTSIDE_DELIVERY_HOURS",
    "RESTAURANT_WITHOUT_DELIVERY_PERSON",
    "RISK_AREA",
    "SYSTEMIC_ISSUES",
    "UNAVAILABLE_ITEM",
  ]);
});
