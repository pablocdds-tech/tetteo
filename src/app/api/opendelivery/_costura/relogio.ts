import { executarFilaOd } from "@/connectors/opendelivery/fila";
import { portasDoPdv } from "./portas";

/**
 * O RELÓGIO DO OPEN DELIVERY: a cada 5 segundos, uma volta da fila.
 *
 * Mora aqui, e não no conector, porque a fila precisa do PDV para aceitar o
 * pedido e ler o andamento da venda. `OPENDELIVERY_WORKER_ENABLED=false`
 * desliga o processamento sem desligar o recebimento dos avisos.
 */
export function iniciarRelogioOpenDelivery() {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.OPENDELIVERY_WORKER_ENABLED === "false"
  )
    return;
  const global = globalThis as typeof globalThis & {
    odRelogio?: ReturnType<typeof setInterval>;
    odOcupado?: boolean;
  };
  if (global.odRelogio) return;
  global.odRelogio = setInterval(() => {
    if (global.odOcupado) return;
    global.odOcupado = true;
    void executarFilaOd(portasDoPdv)
      .catch(() =>
        console.error("[opendelivery] Fila temporariamente indisponível."),
      )
      .finally(() => {
        global.odOcupado = false;
      });
  }, 5_000);
  global.odRelogio.unref();
}
