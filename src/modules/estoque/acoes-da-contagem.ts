"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { obterContexto } from "@/core/sessao/contexto";

import { lerQuantidade } from "./schemas/conversao";
import { LIMITE_DO_MOTIVO } from "./schemas/motivo";
import {
  corrigirItem,
  desistirDaRecontagem,
  justificarItem,
  pedirRecontagem,
} from "./services/conferencia";
import { fecharContagem } from "./services/contagens";
import {
  enviarContagem,
  registrarItem,
  type ResultadoDaEscrita,
  type ResumoDoEnvio,
} from "./services/folha";

/**
 * AS AÇÕES DA CONTAGEM.
 *
 * Diferente das ações de formulário em `acoes.ts`, estas recebem OBJETOS e
 * devolvem objetos: são chamadas pelo aparelho de quem conta, item a item, e
 * pela tela de conferência, decisão a decisão.
 *
 * Tudo o que chega aqui veio de um navegador, então é validado antes de tocar
 * em qualquer serviço — o tipo do TypeScript não existe do lado de lá da rede.
 *
 * Nenhuma ação de GRAVAR ITEM revalida a página: redesenhar a folha inteira a
 * cada quantidade digitada faria a tela piscar sob o dedo de quem está
 * contando. O aparelho mantém o próprio estado; a página só é refeita quando
 * a contagem muda de mãos (enviar, pedir recontagem, aprovar).
 */

const SEM_SESSAO = "Sua sessão expirou. Entre de novo para continuar.";

const marcacao = z.enum(["NAO_LOCALIZADO", "A_CONFIRMAR"]).nullable();
const milesimos = z.number().int().min(0).max(999_999_999_999);

const esquemaDaEscrita = z.object({
  insumoId: z.string().min(1).max(40),
  chave: z.string().min(8).max(80),
  base: z.object({ milesimos: milesimos.nullable(), marcacao }),
  acao: z.enum(["CONTAR", "NAO_LOCALIZADO", "LIMPAR"]),
  parcelas: z
    .array(
      z.object({
        apresentacaoId: z.string().min(1).max(40).nullable(),
        milesimos,
      }),
    )
    .max(40),
  aConfirmar: z.boolean(),
  avariadoMilesimos: milesimos.nullable(),
  observacao: z.string().max(400).nullable(),
  forcar: z.boolean(),
});

const id = z.string().min(1).max(40);

function mensagemDe(erro: unknown) {
  return erro instanceof Error ? erro.message : "Não deu para concluir.";
}

/** Grava a contagem de um item. Chamada pelo aparelho, uma por item. */
export async function registrarItemAcao(
  contagemId: string,
  escrita: unknown,
): Promise<ResultadoDaEscrita> {
  const contexto = await obterContexto();
  if (!contexto) return { situacao: "RECUSADO", motivo: SEM_SESSAO };

  const analise = esquemaDaEscrita.safeParse(escrita);
  if (!id.safeParse(contagemId).success || !analise.success) {
    return { situacao: "RECUSADO", motivo: "Dados da contagem inválidos." };
  }

  try {
    return await registrarItem(contexto, contagemId, analise.data);
  } catch (erro) {
    return { situacao: "RECUSADO", motivo: mensagemDe(erro) };
  }
}

export type RespostaDeAcao<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : { dados: T }))
  | { ok: false; erro: string };

/** Envia a contagem para conferência. Repetida, devolve o mesmo resumo. */
export async function enviarContagemAcao(
  contagemId: string,
): Promise<RespostaDeAcao<ResumoDoEnvio>> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (!id.safeParse(contagemId).success) {
    return { ok: false, erro: "Contagem não informada." };
  }

  try {
    const dados = await enviarContagem(contexto, contagemId);
    revalidatePath("/estoque");
    revalidatePath("/estoque/contagens");
    revalidatePath(`/estoque/contagens/${contagemId}`);
    return { ok: true, dados };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

// ---------------------------------------------------------------------------
// CONFERÊNCIA
// ---------------------------------------------------------------------------

function revalidarConferencia(contagemId: string) {
  revalidatePath("/estoque");
  revalidatePath("/estoque/contagens");
  revalidatePath(`/estoque/contagens/${contagemId}`);
}

export async function pedirRecontagemAcao(
  contagemId: string,
  pedidos: { insumoId: string; motivo: string }[],
): Promise<RespostaDeAcao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = z
    .array(z.object({ insumoId: id, motivo: z.string().max(400) }))
    .min(1)
    .max(500)
    .safeParse(pedidos);
  if (!id.safeParse(contagemId).success || !analise.success) {
    return { ok: false, erro: "Escolha ao menos um item para recontar." };
  }

  try {
    await pedirRecontagem(contexto, contagemId, analise.data);
    revalidarConferencia(contagemId);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

export async function desistirDaRecontagemAcao(
  contagemId: string,
): Promise<RespostaDeAcao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (!id.safeParse(contagemId).success) {
    return { ok: false, erro: "Contagem não informada." };
  }

  try {
    await desistirDaRecontagem(contexto, contagemId);
    revalidarConferencia(contagemId);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

export async function justificarItemAcao(
  contagemId: string,
  insumoId: string,
  justificativa: string,
): Promise<RespostaDeAcao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (
    !id.safeParse(contagemId).success ||
    !id.safeParse(insumoId).success ||
    typeof justificativa !== "string"
  ) {
    return { ok: false, erro: "Dados inválidos." };
  }

  try {
    await justificarItem(contexto, contagemId, insumoId, justificativa);
    revalidarConferencia(contagemId);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

export async function corrigirItemAcao(
  contagemId: string,
  insumoId: string,
  quantidade: string,
  justificativa: string,
): Promise<RespostaDeAcao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };
  if (
    !id.safeParse(contagemId).success ||
    !id.safeParse(insumoId).success ||
    typeof quantidade !== "string" ||
    typeof justificativa !== "string"
  ) {
    return { ok: false, erro: "Dados inválidos." };
  }

  const leitura = lerQuantidade(quantidade);
  if (!leitura.ok) return { ok: false, erro: leitura.erro };
  if (leitura.milesimos === null) {
    return { ok: false, erro: "Informe a quantidade correta." };
  }

  try {
    await corrigirItem(
      contexto,
      contagemId,
      insumoId,
      leitura.milesimos,
      justificativa,
    );
    revalidarConferencia(contagemId);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}

/**
 * Aprova a contagem e a aplica ao estoque.
 *
 * Aprovar duas vezes é aprovar uma: a segunda chamada encontra a contagem já
 * fechada e volta sem gerar um segundo ajuste.
 */
export async function aprovarContagemAcao(
  contagemId: string,
  naoLocalizadosComoZero: string[],
  motivoDaPropriaContagem?: string,
): Promise<RespostaDeAcao> {
  const contexto = await obterContexto();
  if (!contexto) return { ok: false, erro: SEM_SESSAO };

  const analise = z
    .object({
      naoLocalizadosComoZero: z.array(id).max(500),
      motivoDaPropriaContagem: z.string().max(LIMITE_DO_MOTIVO).optional(),
    })
    .safeParse({ naoLocalizadosComoZero, motivoDaPropriaContagem });
  if (!id.safeParse(contagemId).success || !analise.success) {
    return { ok: false, erro: "Dados inválidos." };
  }

  try {
    await fecharContagem(contexto, contagemId, analise.data);
    revalidarConferencia(contagemId);
    revalidatePath("/estoque/cmv");
    revalidatePath("/estoque/movimentos");
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDe(erro) };
  }
}
