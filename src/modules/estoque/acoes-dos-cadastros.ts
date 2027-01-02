"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import { definirLugarAtivo, moverLugar, salvarLugar } from "./services/lugares";
import { definirMotivoAtivo, salvarMotivo } from "./services/motivos-de-perda";
import { salvarEstoqueMaximo } from "./services/niveis";
import { salvarParametrosDeCompra } from "./services/sugestao-de-compra";
import { salvarTolerancia } from "./services/tolerancias";

/**
 * AS AÇÕES DOS CADASTROS DO ESTOQUE: tolerância por insumo e categoria,
 * prazo e cobertura de compra, estoque máximo, motivos de perda e lugares.
 *
 * Objetos entram, objetos saem. A permissão é conferida no serviço — aqui só
 * se confere a forma do que chegou e se traduz o erro em frase.
 */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

export type RespostaDoCadastro = { ok: true } | { ok: false; erro: string };

const id = z.string().min(1).max(40);
const campo = z.string().max(20);

async function executar(
  caminhos: string[],
  operacao: (
    contexto: NonNullable<Awaited<ReturnType<typeof obterContexto>>>,
  ) => Promise<unknown>,
): Promise<RespostaDoCadastro> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  try {
    await operacao(contexto);
    for (const caminho of caminhos) revalidatePath(caminho);
    return { ok: true };
  } catch (erro) {
    // Erro do banco não vira frase para a pessoa: ela recebe o genérico, e o
    // detalhe fica no log do servidor.
    if (erro instanceof Error && !erro.name.startsWith("PrismaClient")) {
      return { ok: false, erro: erro.message };
    }
    console.error("cadastro do estoque:", erro);
    return { ok: false, erro: "Não deu para salvar agora. Tente de novo." };
  }
}

// ------------------------------------------------------------- tolerância

const esquemaDaTolerancia = z.object({
  alvo: z.union([
    z.object({ insumoId: id }),
    z.object({ categoria: z.string().trim().min(1).max(120) }),
  ]),
  quantidade: campo,
  percentual: campo,
  valor: campo,
});

export async function salvarToleranciaAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = esquemaDaTolerancia.safeParse(dados);
  if (!analise.success) {
    return { ok: false, erro: "Confira os valores da tolerância." };
  }
  const { alvo, ...digitada } = analise.data;
  return executar(
    [
      "/estoque/tolerancias",
      ...("insumoId" in alvo ? [`/estoque/insumos/${alvo.insumoId}`] : []),
    ],
    (contexto) => salvarTolerancia(contexto, alvo, digitada),
  );
}

// ------------------------------------------------------ prazo e cobertura

const dias = z.number().int().min(0).max(365).nullable();

export async function salvarParametrosDeCompraAcao(
  insumoId: string,
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = z
    .object({ prazoEntregaDias: dias, coberturaDias: dias })
    .safeParse(dados);
  if (!id.safeParse(insumoId).success || !analise.success) {
    return {
      ok: false,
      erro: "Prazo e cobertura são números inteiros de dias, de 0 a 365.",
    };
  }
  return executar(
    ["/estoque/compras", `/estoque/insumos/${insumoId}`],
    (contexto) => salvarParametrosDeCompra(contexto, insumoId, analise.data),
  );
}

// --------------------------------------------------------- motivos de perda

const CAMINHOS_DOS_MOTIVOS = [
  "/estoque/perdas/motivos",
  "/estoque/perdas/nova",
];

const esquemaDoMotivo = z.object({
  id: id.nullable(),
  nomeAtual: z.string().max(60).nullable(),
  nome: z.string().max(60),
  exigeObservacao: z.boolean(),
  ordem: z.number().int().min(0).max(9999),
});

export async function salvarMotivoAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = esquemaDoMotivo.safeParse(dados);
  if (!analise.success) {
    return { ok: false, erro: "Confira o nome e a ordem do motivo." };
  }
  return executar(CAMINHOS_DOS_MOTIVOS, (contexto) =>
    salvarMotivo(contexto, analise.data),
  );
}

export async function definirMotivoAtivoAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = z
    .object({ id: id.nullable(), nome: z.string().max(60), ativo: z.boolean() })
    .safeParse(dados);
  if (!analise.success) return { ok: false, erro: "Motivo não informado." };
  return executar(CAMINHOS_DOS_MOTIVOS, (contexto) =>
    definirMotivoAtivo(
      contexto,
      { id: analise.data.id, nome: analise.data.nome },
      analise.data.ativo,
    ),
  );
}

// --------------------------------------------------------- estoque máximo

export async function salvarEstoqueMaximoAcao(
  insumoId: string,
  digitado: unknown,
): Promise<RespostaDoCadastro> {
  const analise = campo.safeParse(digitado);
  if (!id.safeParse(insumoId).success || !analise.success) {
    return { ok: false, erro: "Confira o estoque máximo." };
  }
  return executar(
    ["/estoque/insumos/reposicao", `/estoque/insumos/${insumoId}`],
    (contexto) => salvarEstoqueMaximo(contexto, insumoId, analise.data),
  );
}

// ---------------------------------------------------------------- lugares

const CAMINHOS_DOS_LUGARES = ["/estoque/insumos/lugares", "/estoque/contagens"];

export async function salvarLugarAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = z
    .object({ id: id.nullable(), nome: z.string().max(80) })
    .safeParse(dados);
  if (!analise.success) return { ok: false, erro: "Confira o nome do lugar." };
  return executar(CAMINHOS_DOS_LUGARES, (contexto) =>
    salvarLugar(contexto, analise.data),
  );
}

export async function moverLugarAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = z
    .object({ id, sentido: z.enum(["subir", "descer"]) })
    .safeParse(dados);
  if (!analise.success) return { ok: false, erro: "Lugar não informado." };
  return executar(CAMINHOS_DOS_LUGARES, (contexto) =>
    moverLugar(contexto, analise.data.id, analise.data.sentido),
  );
}

export async function definirLugarAtivoAcao(
  dados: unknown,
): Promise<RespostaDoCadastro> {
  const analise = z.object({ id, ativo: z.boolean() }).safeParse(dados);
  if (!analise.success) return { ok: false, erro: "Lugar não informado." };
  return executar(CAMINHOS_DOS_LUGARES, (contexto) =>
    definirLugarAtivo(contexto, analise.data.id, analise.data.ativo),
  );
}
