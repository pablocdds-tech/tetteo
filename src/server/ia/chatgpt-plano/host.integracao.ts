import assert from "node:assert/strict";
import { after, beforeEach, describe, test } from "node:test";

import { db } from "@/server/db";

import { hostDoServidor } from "./host";
import { limparBanco } from "./integracao/cenario";

beforeEach(async () => {
  await limparBanco();
});

after(async () => {
  await db.$disconnect();
});

describe("o identificador de máquina do servidor", () => {
  test("nasce uma vez, no formato urn:uuid, e não muda", async () => {
    const primeiro = await hostDoServidor();
    assert.match(
      primeiro,
      /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    assert.equal(await hostDoServidor(), primeiro);
    assert.equal(await db.dukeHost.count(), 1);
  });

  test("duas subidas ao mesmo tempo ficam com o mesmo identificador", async () => {
    const [a, b] = await Promise.all([hostDoServidor(), hostDoServidor()]);
    assert.equal(a, b);
    assert.equal(await db.dukeHost.count(), 1);
  });
});
