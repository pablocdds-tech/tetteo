import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  prepararSegredoDeImportacao,
  segredoConfere,
} from "./segredo-de-importacao";

const arquivo = path.join(os.tmpdir(), `tetteo-duke-teste-${process.pid}`);

afterEach(async () => {
  await rm(arquivo, { force: true });
});

describe("o segredo de importação", () => {
  it("é aleatório, tem 64 caracteres e muda a cada subida", async () => {
    await prepararSegredoDeImportacao(arquivo);
    const primeiro = await readFile(arquivo, "utf8");
    assert.match(primeiro, /^[0-9a-f]{64}$/);
    await prepararSegredoDeImportacao(arquivo);
    assert.notEqual(await readFile(arquivo, "utf8"), primeiro);
  });

  it("confere só com o valor exato", async () => {
    await prepararSegredoDeImportacao(arquivo);
    const segredo = await readFile(arquivo, "utf8");
    assert.equal(await segredoConfere(segredo, arquivo), true);
    assert.equal(await segredoConfere(`${segredo}0`, arquivo), false);
    assert.equal(await segredoConfere("a".repeat(64), arquivo), false);
    assert.equal(await segredoConfere("", arquivo), false);
    assert.equal(await segredoConfere(null, arquivo), false);
  });

  it("sem arquivo, ou com arquivo curto, nada confere", async () => {
    assert.equal(await segredoConfere("a".repeat(64), arquivo), false);
    await writeFile(arquivo, "curto");
    assert.equal(await segredoConfere("curto", arquivo), false);
  });
});
