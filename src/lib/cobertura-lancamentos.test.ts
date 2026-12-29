import test from "node:test";
import assert from "node:assert/strict";
import { lancamentosCobertos } from "./cobertura-lancamentos";

test("cobertura de lançamentos inclui o futuro e denuncia buracos", () => {
  const cursor = "2026-12-29T10:00:00";
  const p = (de: string, ate: string) => ({ de, ate });
  assert.equal(
    lancamentosCobertos("2026-12-27", "2027-06-01", cursor, []),
    true,
  );
  assert.equal(
    lancamentosCobertos("2026-12-27", "2028-06-01", cursor, []),
    false,
  );
  assert.equal(
    lancamentosCobertos("2026-12-01", "2026-12-29", cursor, []),
    false,
  );
  const dez = p("2026-12-14", "2026-12-28"),
    nov = p("2026-11-29", "2026-12-13");
  assert.equal(
    lancamentosCobertos("2026-12-01", "2027-01-31", cursor, [dez, nov]),
    true,
  );
  assert.equal(
    lancamentosCobertos("2026-12-01", "2027-01-31", cursor, [nov]),
    false,
  );
  assert.equal(
    lancamentosCobertos("2026-12-29", "2026-12-29", null, []),
    false,
  );
});
