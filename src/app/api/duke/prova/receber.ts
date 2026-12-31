import { z } from "zod";

import { acharUnidade } from "@/core/agente/contexto";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { AVISOS } from "@/modules/duke/avisos";
import { MARCA_DA_FOTO } from "@/modules/duke/schemas/entrada";
import {
  fotoParaOModelo,
  turnoDoDono,
  type FotoParaOModelo,
} from "@/modules/duke/schemas/foto";
import { donoPorEmail } from "@/modules/duke/services/dono";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";
import type { Motor } from "@/server/agente/tipos";

import { atenderDono, type Atendimento } from "../_costura/atender";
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
 * A pergunta pode levar uma foto de teste e uma pergunta seguinte. É como se
 * prova, sem o aparelho do dono, que o modelo do plano lê imagem e que a
 * conversa continua depois dela: a pergunta seguinte roda sobre a conversa
 * como ela fica guardada, sem a imagem. Nada da prova é gravado.
 *
 * Depois das travas da porta interna:
 *
 *   400  formato inválido, ou foto que não é a imagem que diz ser
 *   404  o e-mail não é de um dono de Duke
 *   422  a unidade pedida não existe para o dono
 *   409  o Duke não pode responder agora (sem modelo, conexão caída, sem acesso)
 *   200  a resposta — do modelo ou o aviso fixo — e o resumo do que foi feito
 *
 * A resposta leva o texto que o dono leria e o resumo das consultas. Nunca
 * token, e nunca o resultado bruto das ferramentas.
 */

/** A foto da prova é uma imagem de teste: até 1 MB. No WhatsApp, até 5 MB. */
export const LIMITE_DA_FOTO_DA_PROVA = 1024 * 1024;

/** Cabem a foto em base64, que é um terço maior, e o resto do pedido. */
export const LIMITE_DO_CORPO = 1_500_000;

export const corpoDaProva = z
  .object({
    usuarioEmail: z.email().max(320),
    pergunta: z.string().trim().min(1).max(2_000),
    unidade: z.string().trim().min(1).max(80).optional(),
    foto: z
      .object({
        mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
        base64: z
          .string()
          .min(4)
          .max(Math.ceil(LIMITE_DA_FOTO_DA_PROVA / 3) * 4)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      })
      .strict()
      .optional(),
    /** A pergunta seguinte, feita sobre a conversa sem a imagem. */
    depois: z.string().trim().min(1).max(2_000).optional(),
  })
  .strict();

/** O que a prova conta de um atendimento: a resposta e o resumo do ciclo. */
function resumir(
  atendimento: Extract<Atendimento, { tipo: "atendido" }>,
  modeloDaConexao: string | null,
) {
  const { resultado } = atendimento;
  const modelos = resultado.passos.filter((p) => p.tipo === "modelo");
  const consultas = resultado.passos.filter((p) => p.tipo === "ferramenta");
  return {
    resposta: atendimento.texto,
    desfecho: resultado.desfecho.tipo,
    // Só o tipo da falha, em código: é como a prova mostra o que a OpenAI recusou.
    ...(resultado.desfecho.tipo === "falha"
      ? { falha: resultado.desfecho.falha }
      : {}),
    modelo: modelos.at(-1)?.modelo ?? modeloDaConexao,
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
  };
}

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
  const { usuarioEmail, pergunta, unidade, foto, depois } = lido.data;

  // A foto é conferida pelos bytes, como a que chega pelo WhatsApp.
  const fotos: FotoParaOModelo[] = [];
  if (foto) {
    const bytes = Buffer.from(foto.base64, "base64");
    const pronta =
      bytes.length <= LIMITE_DA_FOTO_DA_PROVA &&
      bytes.toString("base64") === foto.base64
        ? fotoParaOModelo(bytes, foto.mime)
        : null;
    if (!pronta) {
      return responder(400, {
        ok: false,
        erro: "foto inválida: use JPG, PNG ou WebP de até 1 MB",
      });
    }
    fotos.push(pronta);
  }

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

  // O turno é montado como no WhatsApp: a marca de foto antes da pergunta, e
  // a imagem só no que vai ao modelo.
  const turno = turnoDoDono(
    fotos.length > 0 ? `${MARCA_DA_FOTO} ${pergunta}` : pergunta,
    fotos,
  );
  const atender = (entrada: Parameters<typeof atenderDono>[0]["entrada"]) =>
    atenderDono({
      conexao,
      entrada,
      unidadePadraoId,
      motor: deps.motor,
      agora: deps.agora,
    });
  const recusada = (motivo: string, aviso: string) => {
    console.warn(`[duke] prova recusada (${motivo})`);
    return responder(409, { ok: false, erro: aviso });
  };

  const atendimento = await atender([turno.aoModelo]);
  if (atendimento.tipo === "recusado") {
    return recusada(atendimento.motivo, atendimento.aviso);
  }
  const primeira = resumir(atendimento, conexao.modelo);
  console.info(
    `[duke] prova: ${primeira.desfecho}, ${primeira.consultas.length} consultas, ${primeira.duracaoMs} ms`,
  );

  // A pergunta seguinte só roda se a primeira teve resposta, e leva a
  // conversa como ela fica guardada: o texto do turno, sem a imagem.
  let seguinte: ReturnType<typeof resumir> | null = null;
  if (
    depois !== undefined &&
    atendimento.resultado.desfecho.tipo === "resposta"
  ) {
    const segundo = await atender([
      turno.guardado,
      ...atendimento.resultado.acrescimos,
      { tipo: "usuario", partes: [{ tipo: "texto", texto: depois }] },
    ]);
    if (segundo.tipo === "recusado") {
      return recusada(segundo.motivo, segundo.aviso);
    }
    seguinte = resumir(segundo, conexao.modelo);
    console.info(
      `[duke] prova, pergunta seguinte: ${seguinte.desfecho}, ${seguinte.consultas.length} consultas, ${seguinte.duracaoMs} ms`,
    );
  }

  return responder(200, {
    ok: true,
    ...primeira,
    ...(depois !== undefined ? { depois: seguinte } : {}),
  });
}
