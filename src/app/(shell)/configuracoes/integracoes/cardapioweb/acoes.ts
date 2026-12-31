"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { ErroCw, configCw } from "@/connectors/cardapioweb/config";
import { escopoCw } from "@/connectors/cardapioweb/seguranca";
import { salvarConfiguracaoCw } from "@/connectors/cardapioweb/configuracao";
import { resolverDivergenciaCw } from "@/connectors/cardapioweb/divergencias";
import {
  alterarImportacaoCw,
  iniciarImportacaoCw,
  previaHistoricoCw,
} from "@/connectors/cardapioweb/historico";
import {
  atualizarCadastrosCw,
  salvarMapeamentoCw,
} from "@/connectors/cardapioweb/mapeamentos";
import { CAPACIDADES_CW } from "@/connectors/cardapioweb/modos";
import { reprocessarCw } from "@/connectors/cardapioweb/painel";
import { solicitarEnvioCw } from "@/connectors/cardapioweb/saida";
import {
  ativarRecebimentoOauthCw,
  confirmarLegadoCw,
  desativarRecebimentoCw,
  prepararLegadoCw,
} from "@/connectors/cardapioweb/recebimento";
import {
  cancelarCw,
  confirmarCw,
  consultarCw,
  desconectarCw,
  iniciarCw,
} from "@/connectors/cardapioweb/servico";

const MOSTRAM_MOTIVO = new Set([
  "envio",
  "envio_invalido",
  "periodo",
  "historico",
  "mapeamento",
  "divergencia",
  "reprocessar",
  "versao",
  "modelo",
  "validacao",
]);
const caminho = "/configuracoes/integracoes/cardapioweb";
/** Datas do formulário valem no horário de Brasília. */
function periodo(dados: FormData) {
  const de = String(dados.get("de") || "");
  const ate = String(dados.get("ate") || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate))
    throw new ErroCw("periodo", "Informe as duas datas do período.");
  const fim = new Date(`${ate}T23:59:59-03:00`);
  return {
    de,
    ate,
    inicio: new Date(`${de}T00:00:00-03:00`),
    fim: fim.getTime() > Date.now() ? new Date() : fim,
  };
}
export async function acaoCardapioWeb(dados: FormData): Promise<void> {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  let destino = caminho;
  try {
    const scope = escopoCw(sessao);
    const id = String(dados.get("id") || "");
    switch (dados.get("acao")) {
      case "preparar-legado": {
        const ambiente = dados.get("ambiente");
        if (ambiente !== "sandbox" && ambiente !== "producao")
          throw new ErroCw("configuracao", "Ambiente inválido.");
        await prepararLegadoCw(
          scope,
          ambiente,
          String(dados.get("apiKey") || "").trim(),
          String(dados.get("webhookToken") || "").trim(),
        );
        destino += "?aviso=conferir";
        break;
      }
      case "confirmar-legado":
        await confirmarLegadoCw(scope, id);
        destino += "?aviso=webhook-ativo";
        break;
      case "desativar-webhook":
        await desativarRecebimentoCw(scope, id);
        destino += "?aviso=webhook-pausado";
        break;
      case "conectar": {
        const inicio = await iniciarCw(scope);
        (await cookies()).set("tetteo.cw.oauth", inicio.state, {
          httpOnly: true,
          secure: configCw().redirectUri.startsWith("https:"),
          sameSite: "lax",
          path: "/api/cardapioweb/callback",
          maxAge: 600,
        });
        destino = inicio.url;
        break;
      }
      case "confirmar":
      case "cancelar":
        if (!/^[a-z0-9]{1,100}$/i.test(id))
          throw new ErroCw("state", "Autorização inválida.");
        if (dados.get("acao") === "confirmar") await confirmarCw(scope, id);
        else await cancelarCw(scope, id);
        destino += "?aviso=salvo";
        break;
      case "consultar":
        await consultarCw(scope);
        destino += "?aviso=consultado";
        break;
      case "desconectar":
        await desconectarCw(scope);
        destino += "?aviso=desconectada";
        break;
      case "ativar-oauth":
        await ativarRecebimentoOauthCw(scope);
        destino += "?aviso=oauth-ativo";
        break;
      case "salvar-configuracao": {
        const ambiente = dados.get("ambiente");
        if (ambiente !== "sandbox" && ambiente !== "producao")
          throw new ErroCw("configuracao", "Ambiente inválido.");
        await salvarConfiguracaoCw(
          scope,
          ambiente,
          {
            modo: String(dados.get("modo") || ""),
            versao: Number(dados.get("versao") || 0),
            // Caixa desmarcada não vem no formulário: ausência é "desligado".
            capacidades: Object.fromEntries(
              CAPACIDADES_CW.map((c) => [c, dados.get(`cap_${c}`) === "on"]),
            ),
          },
          sessao.permissoes.has("*"),
        );
        destino += "?aba=configuracoes&aviso=configuracao-salva";
        break;
      }
      case "atualizar-cadastros":
        await atualizarCadastrosCw(scope, id);
        destino += "?aba=mapeamentos&aviso=cadastros-lidos";
        break;
      case "salvar-mapeamento": {
        const externo = String(dados.get("externo") || "");
        await salvarMapeamentoCw(
          scope,
          id,
          String(dados.get("tipo") || ""),
          String(dados.get("chave") || ""),
          externo ? Number(externo) : null,
        );
        destino += "?aba=mapeamentos&aviso=mapeamento-salvo";
        break;
      }
      case "previa-historico": {
        const p = periodo(dados);
        const previa = await previaHistoricoCw(scope, id, p.inicio, p.fim);
        destino += `?${new URLSearchParams({
          aba: "historico",
          de: p.de,
          ate: p.ate,
          total: String(previa.totalPedidos),
          amostra: String(previa.amostra),
          ja: String(previa.amostraJaImportados),
        })}`;
        break;
      }
      case "iniciar-historico": {
        const p = periodo(dados);
        await iniciarImportacaoCw(scope, id, p.inicio, p.fim);
        destino += "?aba=historico&aviso=historico-iniciado";
        break;
      }
      case "historico":
        await alterarImportacaoCw(scope, id, String(dados.get("op") || ""));
        destino += "?aba=historico&aviso=historico-alterado";
        break;
      case "resolver-divergencia": {
        const resolucao = String(dados.get("resolucao") || "");
        if (
          resolucao !== "IGNORAR" &&
          resolucao !== "VINCULAR" &&
          resolucao !== "PEDIDO_DISTINTO" &&
          resolucao !== "RESOLVIDA"
        )
          throw new ErroCw("divergencia", "Resolução inválida.");
        await resolverDivergenciaCw(
          scope,
          id,
          resolucao,
          String(dados.get("vinculoId") || "") || undefined,
        );
        destino += "?aba=monitoramento&aviso=divergencia-resolvida";
        break;
      }
      case "reprocessar": {
        const alvo = dados.get("alvo");
        if (alvo !== "evento" && alvo !== "eventos" && alvo !== "saida")
          throw new ErroCw("reprocessar", "Alvo inválido.");
        await reprocessarCw(scope, alvo, id || undefined);
        destino += "?aba=monitoramento&aviso=reprocessado";
        break;
      }
      case "enviar-pedido": {
        if (!pode(sessao, "pdv.operar"))
          throw new ErroCw("permissao", "Sem permissão para operar pedidos.");
        const envio = await solicitarEnvioCw(scope, id);
        destino += `?aba=monitoramento&aviso=${envio.repetido ? "envio-repetido" : "envio-solicitado"}`;
        break;
      }
      default:
        throw new ErroCw("acao", "Ação inválida.");
    }
  } catch (erro) {
    const aba = /[?&]aba=([a-z]+)/.exec(String(dados.get("voltar") || ""))?.[1];
    const query = new URLSearchParams({
      ...(aba ? { aba } : {}),
      aviso: erro instanceof ErroCw ? erro.codigo : "interno",
    });
    // Motivos de recusa do envio: texto curto, sem dados do cliente.
    if (erro instanceof ErroCw && MOSTRAM_MOTIVO.has(erro.codigo))
      query.set(
        "motivo",
        [erro.message, ...erro.detalhes.slice(0, 4)].join(" ").slice(0, 500),
      );
    destino = `${caminho}?${query}`;
  }
  revalidatePath(caminho);
  redirect(destino);
}
