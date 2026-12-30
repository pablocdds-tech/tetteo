import { manterSessaoViva } from "./renovacao";

/**
 * O RELÓGIO DO DUKE — bate a cada 30 minutos e confere se a sessão com o
 * ChatGPT precisa de renovação. Roda dentro do processo do Tetteo.
 *
 * Duas réplicas batendo juntas não atrapalham: a renovação tem trava no
 * banco. O log diz só o resultado; nunca um token.
 */

const INTERVALO_MS = 30 * 60_000;
const PRIMEIRA_BATIDA_MS = 60_000;

let ligado = false;

async function bater(): Promise<void> {
  try {
    for (const vida of await manterSessaoViva()) {
      if (vida.resultado !== "em-dia") {
        console.info(`[duke] sessão do ChatGPT: ${vida.resultado}`);
      }
    }
  } catch {
    console.error("[duke] a conferência da sessão do ChatGPT falhou");
  }
}

export function iniciarRelogioDoDuke(): void {
  if (ligado || process.env.DUKE_RELOGIO_ENABLED === "false") return;
  ligado = true;
  // `unref`: o relógio não segura o processo aberto na hora de desligar.
  setTimeout(() => void bater(), PRIMEIRA_BATIDA_MS).unref();
  setInterval(() => void bater(), INTERVALO_MS).unref();
}
