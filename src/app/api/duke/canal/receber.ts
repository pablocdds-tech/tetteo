import { z } from "zod";

import { acharUnidade } from "@/core/agente/contexto";
import { contextoDeFundo } from "@/core/sessao/nucleo";
import { mascararTelefone } from "@/lib/telefone";
import { AVISOS } from "@/modules/duke/avisos";
import {
  canalDoDono,
  contasParticularesDoDono,
  definirUnidadePadrao,
  ligarCanal,
  NOME_DE_INSTANCIA,
  pausarCanal,
} from "@/modules/duke/services/canal";
import { donoPorEmail } from "@/modules/duke/services/dono";
import {
  aparelhoPareado,
  gerarCodigoDePareamento,
  revogarPareamento,
} from "@/modules/duke/services/pareamento";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";

import { abrirPortaInterna, responder } from "../_costura/porta-interna";
import {
  enderecoDoWebhook,
  EVENTOS_DO_DUKE,
  provedorDoAmbiente,
  type ProvedorDoCanal,
} from "../_costura/provedor";

/**
 * A PORTA DO CANAL — o que o dono faz com o número do Duke, do computador
 * dele, enquanto a tela não existe (ela chega no marco 5).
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
    const provedor = provedorDe({ instancia: pedido.instancia });
    if (!provedor) {
      return responder(503, {
        ok: false,
        erro: "o Evolution não está configurado no servidor",
      });
    }
    // Antes de gravar: a instância já entrega mensagens a outro sistema?
    const atual = await provedor.lerEventos();
    if (!atual.ok) {
      return responder(502, {
        ok: false,
        erro: "o Evolution não respondeu sobre essa instância",
      });
    }
    const jaEhDoDuke = (url: string | null, canalId: string) =>
      url !== null && url === enderecoDoWebhook(canalId, env);
    const existente = await canalDoDono(conexao.usuarioId);
    if (
      atual.valor.ativo &&
      atual.valor.url &&
      !(existente && jaEhDoDuke(atual.valor.url, existente.id)) &&
      !pedido.substituir
    ) {
      return responder(409, {
        ok: false,
        erro: "essa instância já entrega as mensagens a outro sistema: repita confirmando a troca",
      });
    }

    const ligacao = await ligarCanal({
      conexao,
      instancia: pedido.instancia,
      env,
    });
    if (!ligacao.ok) {
      console.warn(`[duke] canal recusado (${ligacao.status})`);
      return responder(ligacao.status, { ok: false, erro: ligacao.erro });
    }
    const url = enderecoDoWebhook(ligacao.canal.id, env);
    if (!url) {
      return responder(503, {
        ok: false,
        erro: "o endereço público do Tetteo (APP_URL) precisa ser https",
      });
    }
    const configurado = await provedor.configurarEventos({
      url,
      senha: ligacao.segredo,
      eventos: EVENTOS_DO_DUKE,
    });
    if (!configurado.ok) {
      return responder(502, {
        ok: false,
        erro: "o canal foi gravado, mas o Evolution não aceitou o webhook: repita o comando",
      });
    }
    console.info("[duke] canal ligado");
    return responder(200, {
      ok: true,
      instancia: ligacao.canal.instancia,
      criado: ligacao.criado,
    });
  }

  const canal = await canalDoDono(conexao.usuarioId);

  if (pedido.acao === "situacao") {
    const provedor = canal ? provedorDe(canal) : null;
    const [conexaoDoNumero, webhook, aparelho, contas] = await Promise.all([
      provedor?.consultarConexao() ?? null,
      provedor?.lerEventos() ?? null,
      canal ? aparelhoPareado(canal.id) : null,
      contasParticularesDoDono(conexao.organizacaoId, conexao.usuarioId),
    ]);
    const sessao = await contextoDeFundo(conexao.usuarioId, null);
    return responder(200, {
      ok: true,
      canal: canal
        ? {
            instancia: canal.instancia,
            pausado: canal.pausado,
            unidadePadrao:
              sessao?.unidadesVisiveis.find(
                (u) => u.id === canal.unidadePadraoId,
              )?.nome ?? null,
            ultimaMensagemRecebidaEm:
              canal.webhookVistoEm?.toISOString() ?? null,
            numeroConectado:
              conexaoDoNumero?.tipo === "ok"
                ? conexaoDoNumero.estado === "CONECTADO"
                : null,
            webhookNoDuke:
              webhook?.ok === true
                ? webhook.valor.ativo &&
                  webhook.valor.url === enderecoDoWebhook(canal.id, env)
                : null,
          }
        : null,
      // Só os últimos dígitos: o telefone inteiro não sai do servidor.
      aparelho: aparelho ? mascararTelefone(aparelho.telefone) : null,
      modelo: conexao.modelo,
      contasParticulares: contas,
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
