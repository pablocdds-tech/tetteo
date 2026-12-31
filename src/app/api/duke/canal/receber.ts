import { z } from "zod";

import { acharUnidade } from "@/core/agente/contexto";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { AVISOS } from "@/modules/duke/avisos";
import {
  canalDoDono,
  definirUnidadePadrao,
  NOME_DE_INSTANCIA,
  pausarCanal,
} from "@/modules/duke/services/canal";
import { donoPorEmail } from "@/modules/duke/services/dono";
import {
  gerarCodigoDePareamento,
  revogarPareamento,
} from "@/modules/duke/services/pareamento";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";

import { ligarNumero, situacaoDoNumero } from "../_costura/numero";
import { abrirPortaInterna, responder } from "../_costura/porta-interna";
import { provedorDoAmbiente, type ProvedorDoCanal } from "../_costura/provedor";

/**
 * A PORTA DO CANAL — o que o dono faz com o número do Duke, do computador
 * dele. A tela do Duke faz o mesmo, pela sessão dele no Tetteo.
 *
 *   situacao   o número ligado, o aparelho pareado e de onde escolher
 *   ligar      liga o Duke a uma instância do Evolution e aponta o webhook
 *   parear     gera o código de 6 dígitos que o dono envia pelo WhatsApp
 *   desparear  revoga o aparelho pareado
 *   pausar / retomar
 *   unidade    escolhe, ou limpa, a unidade padrão
 *
 * Depois das travas da porta interna (segredo da subida, tamanho, JSON), só o
 * DONO de um Duke passa. A resposta nunca leva o segredo do webhook nem o
 * telefone inteiro.
 */

export const LIMITE_DO_CORPO = 4_096;

export const corpoDoCanal = z
  .object({
    usuarioEmail: z.email().max(320),
    acao: z.enum([
      "situacao",
      "ligar",
      "parear",
      "desparear",
      "pausar",
      "retomar",
      "unidade",
    ]),
    instancia: z.string().trim().regex(NOME_DE_INSTANCIA).optional(),
    /** Confirma trocar o webhook de uma instância que já entrega a outro sistema. */
    substituir: z.boolean().optional(),
    /** O nome da unidade padrão; `null` limpa. */
    unidade: z.string().trim().min(1).max(80).nullable().optional(),
  })
  .strict();

type Ambiente = Record<string, string | undefined>;

export async function receberCanal(
  request: Request,
  deps: {
    arquivoDoSegredo?: string;
    provedor?: ProvedorDoCanal;
    env?: Ambiente;
    agora?: () => Date;
  } = {},
): Promise<Response> {
  const porta = await abrirPortaInterna(request, {
    limite: LIMITE_DO_CORPO,
    arquivoDoSegredo: deps.arquivoDoSegredo,
  });
  if (!porta.ok) return porta.resposta;

  const lido = corpoDoCanal.safeParse(porta.corpo);
  if (!lido.success) {
    return responder(400, { ok: false, erro: "formato inválido" });
  }
  const pedido = lido.data;
  const env = deps.env ?? process.env;
  const provedorDe = deps.provedor ?? provedorDoAmbiente(env);
  const agora = (deps.agora ?? (() => new Date()))();

  const dono = await donoPorEmail(pedido.usuarioEmail);
  if (!dono.ok) return responder(dono.status, { ok: false, erro: dono.erro });
  const { conexao } = dono;

  // --- ligar: o único pedido que não exige um canal já existente -----------
  if (pedido.acao === "ligar") {
    if (!pedido.instancia) {
      return responder(400, { ok: false, erro: "informe a instância" });
    }
    const ligacao = await ligarNumero({
      conexao,
      instancia: pedido.instancia,
      substituir: pedido.substituir === true,
      provedor: provedorDe,
      env,
    });
    if (!ligacao.ok) {
      return responder(ligacao.status, { ok: false, erro: ligacao.erro });
    }
    return responder(200, {
      ok: true,
      instancia: ligacao.instancia,
      criado: ligacao.criado,
    });
  }

  const canal = await canalDoDono(conexao.usuarioId);

  if (pedido.acao === "situacao") {
    const situacao = await situacaoDoNumero({
      conexao,
      canal,
      provedor: provedorDe,
      env,
    });
    return responder(200, {
      ok: true,
      canal: situacao.canal,
      aparelho: situacao.aparelho,
      modelo: conexao.modelo,
      contasParticulares: situacao.contasParticulares,
    });
  }

  if (!canal) {
    return responder(409, {
      ok: false,
      erro: "o Duke ainda não tem um número ligado",
    });
  }

  if (pedido.acao === "parear") {
    const { codigo, validoAte } = await gerarCodigoDePareamento(
      canal.id,
      agora,
    );
    console.info("[duke] código de pareamento gerado");
    return responder(200, {
      ok: true,
      codigo,
      validoAte: validoAte.toISOString(),
    });
  }

  if (pedido.acao === "desparear") {
    const revogados = await revogarPareamento(canal.id, agora);
    if (revogados > 0) console.info("[duke] aparelho despareado");
    return responder(200, { ok: true, revogados });
  }

  if (pedido.acao === "pausar" || pedido.acao === "retomar") {
    const pausado = pedido.acao === "pausar";
    await pausarCanal(canal, pausado);
    console.info(`[duke] ${pausado ? "pausado" : "retomado"}`);
    return responder(200, { ok: true, pausado });
  }

  // --- unidade ---------------------------------------------------------------
  if (pedido.unidade === undefined) {
    return responder(400, { ok: false, erro: "informe a unidade" });
  }
  if (pedido.unidade === null) {
    await definirUnidadePadrao(canal.id, null);
    return responder(200, { ok: true, unidadePadrao: null });
  }
  const sessao = await contextoDeFundo(conexao.usuarioId, null);
  if (!sessao) return responder(409, { ok: false, erro: AVISOS.semAcesso });
  try {
    const unidade = acharUnidade(sessao.unidadesVisiveis, pedido.unidade);
    await definirUnidadePadrao(canal.id, unidade.id);
    return responder(200, { ok: true, unidadePadrao: unidade.nome });
  } catch (erro) {
    if (erro instanceof ErroDeFerramenta) {
      return responder(422, { ok: false, erro: erro.message });
    }
    throw erro;
  }
}
