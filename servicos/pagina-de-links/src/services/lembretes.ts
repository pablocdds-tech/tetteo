import "server-only";
import { lembretesDevidos } from "@/domain/avisos";
import { relogioLocal } from "@/domain/horarios";
import { comTrava } from "./armazenamento";
import { avisar, lerAvisos } from "./avisos";
import { carregarConfiguracao } from "./configuracao";
import { lerReservas } from "./reservas";
import { whatsappLigado } from "./whatsapp";

export type ResumoDosLembretes = {
  enviados: number;
  incertos: number;
  falhas: number;
};

/**
 * Envia os lembretes da véspera que estão devidos neste instante.
 * Uma rodada por vez: o agendador e o botão do painel nunca correm juntos.
 */
export function rodarLembretes(
  agora: Date,
  opcoes: { manual?: boolean; por?: string } = {},
): Promise<ResumoDosLembretes> {
  return comTrava("lembretes", async () => {
    const resumo: ResumoDosLembretes = { enviados: 0, incertos: 0, falhas: 0 };
    if (!whatsappLigado()) return resumo;
    const cfg = await carregarConfiguracao();
    const devidos = lembretesDevidos(
      await lerReservas(),
      await lerAvisos(),
      cfg,
      agora,
      relogioLocal,
      { manual: opcoes.manual },
    );
    for (const reserva of devidos) {
      const r = await avisar(cfg, reserva, "lembreteVespera", {
        reenviadoPor: opcoes.por,
      });
      if (r?.tipo === "aceito") resumo.enviados++;
      else if (r?.tipo === "incerto") resumo.incertos++;
      else if (r) resumo.falhas++;
    }
    return resumo;
  });
}

/** Relógio do agendador. Em teste, e só em teste, pode ser fixado por variável de ambiente. */
function agoraDoAgendador(): Date {
  const fixo =
    process.env.RELOGIO_DE_TESTE === "1"
      ? Date.parse(process.env.RELOGIO_FIXO_DO_AGENDADOR ?? "")
      : NaN;
  return Number.isFinite(fixo) ? new Date(fixo) : new Date();
}

let agendado = false;

/**
 * Liga a verificação periódica dentro do próprio servidor. Roda de poucos em
 * poucos minutos; como cada lembrete só sai uma vez, repetir a verificação é
 * inofensivo. Com mais de uma instância do servidor, só uma deve ligar isto.
 */
export function iniciarAgendadorDeLembretes(): void {
  if (agendado || process.env.LEMBRETES_AUTOMATICOS === "0") return;
  agendado = true;
  const pedido = Number(process.env.LEMBRETES_INTERVALO_MS);
  const intervalo = pedido >= 1000 && pedido <= 3_600_000 ? pedido : 5 * 60_000;
  const rodada = () => {
    rodarLembretes(agoraDoAgendador()).catch(() => {
      /* uma rodada que falha não derruba o servidor; a próxima tenta de novo */
    });
  };
  // unref: o agendador nunca segura o processo vivo na hora de desligar
  setInterval(rodada, intervalo).unref();
}
