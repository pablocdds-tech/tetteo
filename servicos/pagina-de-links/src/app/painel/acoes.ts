"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { TIPOS_DE_AVISO } from "@/domain/avisos";
import type { StatusDaReserva } from "@/domain/reservas";
import {
  agoraDoPedido,
  falhasRecentes,
  limparFalhas,
  registrarFalha,
} from "@/services/armazenamento";
import { avisar, avisarMudanca } from "@/services/avisos";
import { carregarConfiguracao } from "@/services/configuracao";
import { rodarLembretes } from "@/services/lembretes";
import {
  atualizarSugestao,
  criarBloqueio,
  excluirCandidatura,
  mudarStatusDaCandidatura,
  mudarStatusDaReserva,
  removerBloqueio,
  reservaPorId,
} from "@/services/painel";
import {
  conferirSenha,
  encerrarSessao,
  exigir,
  iniciarSessao,
} from "@/services/sessao";

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Só volta para dentro do painel: o destino vem de um campo do formulário. */
function voltar(
  f: FormData,
  padrao: string,
  r: { ok: true } | { ok: false; mensagem: string },
): never {
  const pedido = texto(f, "volta");
  const destino = /^\/painel\/[a-z]+(\?[\w=&-]*)?$/.test(pedido)
    ? pedido
    : padrao;
  if (r.ok) redirect(destino);
  redirect(
    `${destino}${destino.includes("?") ? "&" : "?"}erro=${encodeURIComponent(r.mensagem)}`,
  );
}

const JANELA_MS = 10 * 60_000;

export async function entrar(f: FormData) {
  const usuario = texto(f, "usuario").toLowerCase().slice(0, 40);
  const h = await headers();
  const origem = h.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  // Freio duplo, só sobre erros: 10 por origem e 5 por usuário a cada 10 minutos.
  if (
    falhasRecentes(`login:${origem}`, JANELA_MS) >= 10 ||
    falhasRecentes(`login-u:${usuario}`, JANELA_MS) >= 5
  )
    redirect("/painel/entrar?erro=espere");
  const sessao = await conferirSenha(usuario, String(f.get("senha") ?? ""));
  if (!sessao) {
    registrarFalha(`login:${origem}`);
    registrarFalha(`login-u:${usuario}`);
    redirect("/painel/entrar?erro=dados");
  }
  limparFalhas(`login-u:${usuario}`);
  await iniciarSessao(sessao);
  redirect("/painel");
}

export async function sair() {
  await encerrarSessao();
  redirect("/painel/entrar");
}

export async function acaoReserva(f: FormData) {
  const quem = await exigir("reservas");
  const para = texto(f, "para") as StatusDaReserva;
  const r = await mudarStatusDaReserva(quem, texto(f, "id"), para);
  if (r.ok && r.reserva && (para === "confirmada" || para === "cancelada")) {
    const reserva = r.reserva;
    const cfg = await carregarConfiguracao();
    // Depois de responder: avisa o cliente. Falha no aviso não desfaz a mudança.
    after(() =>
      avisarMudanca(
        cfg,
        reserva,
        para === "confirmada" ? "confirmada" : "cancelada_pela_loja",
      ),
    );
  }
  voltar(f, "/painel/reservas", r);
}

/** Reenvia um aviso que não saiu. Um aviso já aceito pela Evolution nunca é repetido. */
export async function acaoReenviarAviso(f: FormData) {
  const quem = await exigir("reservas");
  const tipo = TIPOS_DE_AVISO.find((t) => t === texto(f, "tipo"));
  const reserva = await reservaPorId(texto(f, "id"));
  if (!tipo || !reserva)
    voltar(f, "/painel/reservas", {
      ok: false,
      mensagem: "Aviso não encontrado.",
    });
  const r = await avisar(await carregarConfiguracao(), reserva, tipo, {
    reenviadoPor: quem.usuario,
    mesmoIncerto: f.get("mesmoIncerto") === "sim",
  });
  voltar(
    f,
    "/painel/reservas",
    r === null
      ? {
          ok: false,
          mensagem:
            "Esse aviso não foi reenviado: já saiu antes, está desligado ou o envio automático não está configurado.",
        }
      : r.tipo === "aceito"
        ? { ok: true }
        : { ok: false, mensagem: `O aviso não saiu: ${r.motivo}` },
  );
}

/** Envia agora os lembretes das reservas confirmadas de amanhã que ainda não receberam. */
export async function acaoLembretes(f: FormData) {
  const quem = await exigir("reservas");
  const r = await rodarLembretes(agoraDoPedido(f.get("agora")), {
    manual: true,
    por: quem.usuario,
  });
  const pedido = texto(f, "volta");
  const destino = /^\/painel\/reservas(\?[\w=&-]*)?$/.test(pedido)
    ? pedido
    : "/painel/reservas";
  redirect(
    `${destino}${destino.includes("?") ? "&" : "?"}lembretes=${r.enviados}.${r.incertos}.${r.falhas}`,
  );
}

export async function acaoBloquear(f: FormData) {
  const quem = await exigir("reservas");
  const r = await criarBloqueio(quem, await carregarConfiguracao(), {
    lojaId: texto(f, "lojaId"),
    data: texto(f, "data"),
    inicio: texto(f, "inicio") || undefined,
    fim: texto(f, "fim") || undefined,
    motivo: texto(f, "motivo") || undefined,
  });
  voltar(f, "/painel/reservas", r);
}

export async function acaoDesbloquear(f: FormData) {
  const quem = await exigir("reservas");
  voltar(f, "/painel/reservas", await removerBloqueio(quem, texto(f, "id")));
}

export async function acaoCandidatura(f: FormData) {
  const quem = await exigir("candidaturas");
  voltar(
    f,
    "/painel/candidaturas",
    await mudarStatusDaCandidatura(quem, texto(f, "id"), texto(f, "status")),
  );
}

export async function acaoExcluirCandidatura(f: FormData) {
  const quem = await exigir("candidaturas");
  if (f.get("confirmo") !== "sim")
    voltar(f, "/painel/candidaturas", {
      ok: false,
      mensagem: "Marque a caixa para confirmar a exclusão.",
    });
  voltar(
    f,
    "/painel/candidaturas",
    await excluirCandidatura(quem, texto(f, "id")),
  );
}

export async function acaoSugestao(f: FormData) {
  const quem = await exigir("sugestoes");
  voltar(
    f,
    "/painel/sugestoes",
    await atualizarSugestao(
      quem,
      texto(f, "id"),
      texto(f, "status"),
      texto(f, "resposta"),
    ),
  );
}
