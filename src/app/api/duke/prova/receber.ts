import { z } from "zod";

import { acharUnidade } from "@/core/agente/contexto";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { AVISOS } from "@/modules/duke/avisos";
import { donoPorEmail } from "@/modules/duke/services/dono";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";
import type { Motor } from "@/server/agente/tipos";

import { atenderDono } from "../_costura/atender";
import { abrirPortaInterna, responder } from "../_costura/porta-interna";

/**
 * A PORTA DA PROVA — uma pergunta do dono ao Duke, feita do computador dele.
 *
 * Existe para provar o ciclo, as ferramentas e o modelo de verdade antes de o
 * WhatsApp existir, e para conferir o Duke depois de um novo login. É o
 * terceiro caminho até o motor do plano, decidido pelo dono em 30/12/2026
 * (`docs/duke-threat-model.md`): só funciona de dentro do contêiner, com o
 * segredo desta subida, e só atende o DONO da conexão.
 *
 * Depois das travas da porta interna:
 *
 *   400  formato inválido
 *   404  o e-mail não é de um dono de Duke
 *   422  a unidade pedida não existe para o dono
 *   409  o Duke não pode responder agora (sem modelo, conexão caída, sem acesso)
 *   200  a resposta — do modelo ou o aviso fixo — e o resumo do que foi feito
 *
 * A resposta leva o texto que o dono leria e o resumo das consultas. Nunca
 * token, e nunca o resultado bruto das ferramentas.
 */

export const LIMITE_DO_CORPO = 8_192;

export const corpoDaProva = z
  .object({
    usuarioEmail: z.email().max(320),
    pergunta: z.string().trim().min(1).max(2_000),
    unidade: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export async function receberProva(
  request: Request,
  deps: { arquivoDoSegredo?: string; motor?: Motor; agora?: () => Date } = {},
): Promise<Response> {
  const porta = await abrirPortaInterna(request, {
    limite: LIMITE_DO_CORPO,
    arquivoDoSegredo: deps.arquivoDoSegredo,
  });
  if (!porta.ok) return porta.resposta;

  const lido = corpoDaProva.safeParse(porta.corpo);
  if (!lido.success) {
    return responder(400, { ok: false, erro: "formato inválido" });
  }
  const { usuarioEmail, pergunta, unidade } = lido.data;

  const dono = await donoPorEmail(usuarioEmail);
  if (!dono.ok) return responder(dono.status, { ok: false, erro: dono.erro });
  const { conexao } = dono;

  // A unidade da prova faz o papel da unidade padrão, que chega no marco 3.
  let unidadePadraoId: string | null = null;
  if (unidade !== undefined) {
    const naRede = await contextoDeFundo(conexao.usuarioId, null);
    if (!naRede) return responder(409, { ok: false, erro: AVISOS.semAcesso });
    try {
      unidadePadraoId = acharUnidade(naRede.unidadesVisiveis, unidade).id;
    } catch (erro) {
      if (erro instanceof ErroDeFerramenta) {
        return responder(422, { ok: false, erro: erro.message });
      }
      throw erro;
    }
  }

  const atendimento = await atenderDono({
    conexao,
    entrada: [
      { tipo: "usuario", partes: [{ tipo: "texto", texto: pergunta }] },
    ],
    unidadePadraoId,
    motor: deps.motor,
    agora: deps.agora,
  });
  if (atendimento.tipo === "recusado") {
    console.warn(`[duke] prova recusada (${atendimento.motivo})`);
    return responder(409, { ok: false, erro: atendimento.aviso });
  }

  const { resultado } = atendimento;
  const modelos = resultado.passos.filter((p) => p.tipo === "modelo");
  const consultas = resultado.passos.filter((p) => p.tipo === "ferramenta");
  console.info(
    `[duke] prova: ${resultado.desfecho.tipo}, ${consultas.length} consultas, ${resultado.duracaoMs} ms`,
  );
  return responder(200, {
    ok: true,
    resposta: atendimento.texto,
    desfecho: resultado.desfecho.tipo,
    modelo: modelos.at(-1)?.modelo ?? conexao.modelo,
    chamadasAoModelo: modelos.length,
    consumo: {
      entrada: modelos.reduce((soma, p) => soma + p.entrada, 0),
      saida: modelos.reduce((soma, p) => soma + p.saida, 0),
    },
    duracaoMs: resultado.duracaoMs,
    consultas: consultas.map((p) => ({
      ferramenta: p.nome,
      argumentos: p.argumentos,
      ok: p.ok,
      caracteres: p.resultado.length,
      duracaoMs: p.duracaoMs,
    })),
  });
}
