import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acoesPermitidasCw,
  destinoDaAcaoCw,
  marcoDoStatusCw,
  planejarMarcoCw,
  regrideCw,
} from "./status";

const entrega = { modalidade: "delivery", agendado: false };
const retirada = { modalidade: "takeout", agendado: false };
const agendado = { modalidade: "delivery", agendado: true };

test("ações oficiais levam ao destino documentado", () => {
  assert.equal(
    destinoDaAcaoCw("confirm", "waiting_confirmation", entrega),
    "confirmed",
  );
  assert.equal(
    destinoDaAcaoCw("confirm", "waiting_confirmation", agendado),
    "scheduled_confirmed",
  );
  assert.equal(
    destinoDaAcaoCw("start_preparation", "scheduled_confirmed", agendado),
    "confirmed",
  );
  assert.equal(destinoDaAcaoCw("prepared", "confirmed", entrega), "ready");
  assert.equal(destinoDaAcaoCw("dispatch", "ready", entrega), "released");
  assert.equal(
    destinoDaAcaoCw("dispatch", "ready", retirada),
    "waiting_to_catch",
  );
  assert.equal(destinoDaAcaoCw("delivered", "released", entrega), "delivered");
  assert.equal(
    destinoDaAcaoCw("delivered", "waiting_to_catch", retirada),
    null,
  );
});

test("estado final não aceita nenhuma ação: sem cancelamento nem finalização em dobro", () => {
  for (const final of ["closed", "canceled"])
    assert.deepEqual(acoesPermitidasCw(final, entrega), []);
  assert.equal(destinoDaAcaoCw("cancel", "canceling", entrega), null);
  assert.deepEqual(
    acoesPermitidasCw("closed", {
      modalidade: "closed_table",
      agendado: false,
    }),
    [],
  );
});

test("regressão de status é detectada; status desconhecido não é julgado", () => {
  assert.equal(regrideCw("ready", "confirmed"), true);
  assert.equal(regrideCw("closed", "confirmed"), true);
  assert.equal(regrideCw("confirmed", "ready"), false);
  assert.equal(regrideCw("released", "waiting_to_catch"), false);
  assert.equal(regrideCw("confirmed", "status_novo"), false);
});

test("plano usa o menor caminho de ações oficiais", () => {
  assert.deepEqual(planejarMarcoCw("waiting_confirmation", "ACEITO", entrega), {
    tipo: "acoes",
    acoes: ["confirm"],
  });
  assert.deepEqual(
    planejarMarcoCw("waiting_confirmation", "DESPACHADO", entrega),
    {
      tipo: "acoes",
      acoes: ["confirm", "dispatch"],
    },
  );
  assert.deepEqual(planejarMarcoCw("waiting_confirmation", "PRONTO", entrega), {
    tipo: "acoes",
    acoes: ["confirm", "prepared"],
  });
  assert.deepEqual(planejarMarcoCw("released", "ENTREGUE", entrega), {
    tipo: "acoes",
    acoes: ["delivered"],
  });
  // Retirada não tem "entregue": o marco equivale a finalizar.
  assert.deepEqual(planejarMarcoCw("waiting_to_catch", "ENTREGUE", retirada), {
    tipo: "acoes",
    acoes: ["finalize"],
  });
  assert.deepEqual(planejarMarcoCw("confirmed", "CANCELADO", entrega), {
    tipo: "acoes",
    acoes: ["cancel"],
  });
});

test("marco já alcançado ou ultrapassado não gera chamada (sem loop nem despacho duplicado)", () => {
  assert.deepEqual(planejarMarcoCw("released", "DESPACHADO", entrega), {
    tipo: "nada",
  });
  assert.deepEqual(planejarMarcoCw("released", "ACEITO", entrega), {
    tipo: "nada",
  });
  assert.deepEqual(planejarMarcoCw("delivered", "PRONTO", entrega), {
    tipo: "nada",
  });
  assert.deepEqual(planejarMarcoCw("canceled", "CANCELADO", entrega), {
    tipo: "nada",
  });
});

test("pedido finalizado, cancelado ou sem pagamento recusa novas etapas", () => {
  assert.equal(
    planejarMarcoCw("canceled", "DESPACHADO", entrega).tipo,
    "recusado",
  );
  assert.equal(
    planejarMarcoCw("closed", "CANCELADO", entrega).tipo,
    "recusado",
  );
  assert.equal(
    planejarMarcoCw("pending_online_payment", "ACEITO", entrega).tipo,
    "recusado",
  );
  assert.equal(
    planejarMarcoCw("status_novo", "ACEITO", entrega).tipo,
    "recusado",
  );
  assert.equal(marcoDoStatusCw("waiting_confirmation"), null);
  assert.equal(marcoDoStatusCw("released"), "DESPACHADO");
});
