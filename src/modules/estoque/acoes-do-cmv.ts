"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import {
  fecharSemana,
  reabrirSemana,
  salvarConfiguracaoDoCmv,
} from "./services/fechamento-cmv";

/** As ações do CMV: fechar e reabrir a semana, e gravar a configuração. */

type Resposta = { ok: true } | { ok: false; erro: string };

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";
const mensagem = (e: unknown) =>
  e instanceof Error ? e.message : "Não deu para concluir.";

function revalidar() {
  revalidatePath("/estoque");
  revalidatePath("/estoque/cmv");
  revalidatePath("/estoque/cmv/fechamento");
  revalidatePath("/financeiro");
}

export async function fecharSemanaAcao(
  semana: string,
  aceitarEstimado: boolean,
): Promise<Resposta> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (!dia.safeParse(semana).success)
    return { ok: false, erro: "Semana inválida." };
  try {
    await fecharSemana(contexto, semana, {
      aceitarEstimado: aceitarEstimado === true,
    });
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: mensagem(e) };
  }
}

export async function reabrirSemanaAcao(
  semana: string,
  motivo: string,
): Promise<Resposta> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (!dia.safeParse(semana).success || typeof motivo !== "string") {
    return { ok: false, erro: "Dados inválidos." };
  }
  try {
    await reabrirSemana(contexto, semana, motivo);
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: mensagem(e) };
  }
}

const esquemaDaConfiguracao = z.object({
  // A meta chega em percentual ("38" ou "38,5") e é guardada em pontos-base.
  meta: z
    .string()
    .trim()
    .transform((v) => Number(v.replace(",", ".")))
    .refine(
      (v) => Number.isFinite(v) && v > 0 && v < 100,
      "Meta entre 0 e 100%.",
    ),
  diaInicialDaSemana: z.coerce.number().int().min(0).max(6),
  horaDeCorte: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no formato 04:00."),
  fuso: z.string().min(3).max(60),
  categoriasForaDoCmv: z.array(z.string().min(1).max(80)).max(100),
  categoriasDeEmbalagem: z.array(z.string().min(1).max(80)).max(100),
  embalagensNoCmv: z.boolean(),
  consumoInternoNoCmv: z.boolean(),
  doacoesNoCmv: z.boolean(),
  baseDeReceita: z.enum(["PRODUTOS", "TOTAL"]),
  origemDaReceita: z.enum(["SAIPOS", "PDV", "AMBOS"]),
  janelaDoInventarioHoras: z.coerce.number().int().min(1).max(72),
});

export async function salvarConfiguracaoAcao(
  _anterior: Resposta | null,
  dados: FormData,
): Promise<Resposta> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = esquemaDaConfiguracao.safeParse({
    meta: String(dados.get("meta") ?? ""),
    diaInicialDaSemana: dados.get("diaInicialDaSemana"),
    horaDeCorte: String(dados.get("horaDeCorte") ?? ""),
    fuso: String(dados.get("fuso") ?? ""),
    categoriasForaDoCmv: dados.getAll("categoriasForaDoCmv").map(String),
    categoriasDeEmbalagem: dados.getAll("categoriasDeEmbalagem").map(String),
    embalagensNoCmv: dados.get("embalagensNoCmv") === "on",
    consumoInternoNoCmv: dados.get("consumoInternoNoCmv") === "on",
    doacoesNoCmv: dados.get("doacoesNoCmv") === "on",
    baseDeReceita: dados.get("baseDeReceita"),
    origemDaReceita: dados.get("origemDaReceita"),
    janelaDoInventarioHoras: dados.get("janelaDoInventarioHoras"),
  });
  if (!analise.success) {
    return {
      ok: false,
      erro: analise.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: analise.data.fuso });
  } catch {
    return { ok: false, erro: "Fuso horário desconhecido." };
  }

  const { meta, ...resto } = analise.data;
  try {
    await salvarConfiguracaoDoCmv(contexto, {
      ...resto,
      metaBps: Math.round(meta * 100),
    });
    revalidar();
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: mensagem(e) };
  }
}
