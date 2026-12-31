"use server";

import { after } from "next/server";
import { enviarPeloAtendimento } from "@/app/bio/_costura/whatsapp";
import { TIPOS_DE_AVISO } from "@/modules/links/pagina/avisos";
import type { StatusDaReserva } from "@/modules/links/pagina/reservas";
import { executarAcao } from "@/modules/links/services/acao";
import {
  avisar,
  avisarMudanca,
  escolherNumero,
  rodarLembretes,
} from "@/modules/links/services/avisos";
import {
  excluirCandidatura,
  mudarCandidatura,
} from "@/modules/links/services/candidaturas";
import { ErroLinks } from "@/modules/links/services/escopo";
import {
  criarBloqueio,
  lerReservaDaEquipe,
  mudarReserva,
  paginaDaEquipe,
  removerBloqueio,
} from "@/modules/links/services/reservas";

/**
 * As ações que podem mandar WhatsApp moram aqui, e não no App: só `src/app`
 * pode juntar o módulo com o conector.
 */
const texto = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim().slice(0, 500) : "";
};

export async function mudarReservaAcao(f: FormData) {
  return executarAcao(async (ctx) => {
    const para = texto(f, "para") as StatusDaReserva;
    const pagina = await paginaDaEquipe(ctx);
    const reserva = await mudarReserva(ctx, texto(f, "id"), para);
    if (para === "confirmada" || para === "cancelada")
      after(() =>
        avisarMudanca(
          enviarPeloAtendimento,
          pagina,
          reserva,
          para === "confirmada" ? "confirmada" : "cancelada_pela_loja",
        ),
      );
  });
}

/** Aviso já aceito nunca é repetido; o incerto, só por decisão de quem clicou. */
export async function reenviarAvisoAcao(f: FormData) {
  return executarAcao(async (ctx) => {
    const tipo = TIPOS_DE_AVISO.find((t) => t === texto(f, "tipo"));
    if (!tipo) throw new ErroLinks("Aviso não encontrado.");
    const r = await avisar(
      enviarPeloAtendimento,
      await paginaDaEquipe(ctx),
      await lerReservaDaEquipe(ctx, texto(f, "id")),
      tipo,
      {
        reenviadoPor: ctx.usuario.nome,
        mesmoIncerto: texto(f, "mesmoIncerto") === "sim",
      },
    );
    if (!r)
      throw new ErroLinks(
        "Não foi reenviado: já saiu antes, está desligado ou falta escolher o número.",
      );
    if (r.tipo !== "aceito")
      throw new ErroLinks(`O aviso não saiu: ${r.motivo}`);
    return "Enviado.";
  });
}

export async function lembretesAcao() {
  return executarAcao(async (ctx) => {
    const r = await rodarLembretes(
      enviarPeloAtendimento,
      await paginaDaEquipe(ctx),
      { manual: true, por: ctx.usuario.nome },
    );
    if (!r.enviados && !r.incertos && !r.falhas)
      return "Nenhum lembrete para enviar agora.";
    return [
      `${r.enviados} enviados`,
      r.incertos && `${r.incertos} sem confirmação`,
      r.falhas && `${r.falhas} não enviados`,
    ]
      .filter(Boolean)
      .join(", ");
  });
}

export async function bloquearAcao(f: FormData) {
  return executarAcao(async (ctx) => {
    await criarBloqueio(ctx, (await paginaDaEquipe(ctx)).cfg, {
      lojaId: texto(f, "lojaId"),
      data: texto(f, "data"),
      inicio: texto(f, "inicio") || undefined,
      fim: texto(f, "fim") || undefined,
      motivo: texto(f, "motivo") || undefined,
    });
    return "Bloqueado.";
  });
}
export async function desbloquearAcao(f: FormData) {
  return executarAcao((ctx) => removerBloqueio(ctx, texto(f, "id")));
}
export async function escolherNumeroAcao(f: FormData) {
  return executarAcao(async (ctx) => {
    await escolherNumero(ctx, texto(f, "canal") || null);
    return "Salvo. Vale a partir de agora.";
  });
}
export async function mudarCandidaturaAcao(f: FormData) {
  return executarAcao((ctx) =>
    mudarCandidatura(ctx, texto(f, "id"), texto(f, "status")),
  );
}
export async function excluirCandidaturaAcao(f: FormData) {
  return executarAcao(async (ctx) => {
    if (texto(f, "confirmo") !== "sim")
      throw new ErroLinks("Marque a caixa para confirmar a exclusão.");
    await excluirCandidatura(ctx, texto(f, "id"));
  });
}
