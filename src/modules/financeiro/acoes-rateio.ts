"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";

import { obterContexto } from "@/core/sessao/contexto";

import {
  desativarRegraDeRateio,
  salvarRegraDeRateio,
} from "./services/rateio";

export type EstadoRateio = { erro?: string; ok?: string };

function erroRateio(erro: unknown): EstadoRateio {
  if (erro instanceof ZodError)
    return { erro: erro.issues.map((i) => i.message).join(" ") };
  if (erro instanceof Prisma.PrismaClientKnownRequestError) {
    if (erro.code === "P2002")
      return { erro: "Já existe uma regra de rateio com esse nome." };
    return {
      erro: "Não foi possível salvar. Atualize a página e confira os dados.",
    };
  }
  return {
    erro: erro instanceof Error ? erro.message : "Não foi possível salvar.",
  };
}

function atualizarRateios() {
  // As regras aparecem no cadastro e vão influenciar a visão de lançamentos
  // e o resultado (quando a leitura começar a somar pelas fatias).
  for (const rota of [
    "/financeiro",
    "/financeiro/rateios",
    "/financeiro/centros",
    "/financeiro/lancamentos",
    "/financeiro/pagar",
    "/financeiro/receber",
  ])
    revalidatePath(rota);
}

/**
 * Lê o FormData do formulário de regra: `nome`, `ativa` e as linhas em
 * campos repetidos `centroCustoId[]` + `pontosBase[]` na ordem em que o
 * usuário organizou. O id (quando edição) vai em `id`.
 */
function montarEntradaDeRegra(dados: FormData): unknown {
  const ids = dados.getAll("centroCustoId").map((v) => String(v));
  const pontos = dados.getAll("pontosBase").map((v) => {
    const n = Number(String(v).replace(",", "."));
    // Permitir 70 ou 70.00 (porcentagem) — multiplica por 100 para virar
    // pontos-base. 70 -> 7000; 33.33 -> 3333.
    if (!Number.isFinite(n)) return NaN;
    return Math.round(n * 100);
  });
  const linhas = ids
    .map((centroCustoId, i) => ({
      centroCustoId,
      pontosBase: pontos[i],
    }))
    .filter(
      (l) =>
        l.centroCustoId && Number.isFinite(l.pontosBase) && l.pontosBase > 0,
    );
  return {
    id: dados.get("id") ? String(dados.get("id")) : undefined,
    nome: String(dados.get("nome") ?? ""),
    ativa: dados.get("ativa") !== "off",
    linhas,
  };
}

export async function salvarRegraRateioAcao(
  _estado: EstadoRateio,
  dados: FormData,
): Promise<EstadoRateio> {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  try {
    const entrada = montarEntradaDeRegra(dados);
    await salvarRegraDeRateio(ctx, entrada);
    atualizarRateios();
    return { ok: "Regra de rateio salva." };
  } catch (erro) {
    return erroRateio(erro);
  }
}

export async function desativarRegraRateioAcao(dados: FormData) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  const id = String(dados.get("id") ?? "");
  if (!id) return;
  try {
    await desativarRegraDeRateio(ctx, id);
    atualizarRateios();
  } catch {
    // Silencioso: a tela vai refletir o estado atual do banco de qualquer
    // forma, e o erro só aconteceria por race entre dois usuários.
  }
}
