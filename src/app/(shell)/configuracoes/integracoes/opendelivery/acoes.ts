"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ErroOd } from "@/connectors/opendelivery/config";
import { esquemaDadosLojaOd } from "@/connectors/opendelivery/loja";
import {
  atualizarConexaoOd,
  criarConexaoOd,
  removerConexaoOd,
  salvarLojaOd,
  trocarApiKeyOd,
} from "@/connectors/opendelivery/servico";
import { obterContexto } from "@/core/sessao/contexto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { CAMPOS_DA_LOJA, ERRO_GENERICO, type EstadoOd } from "./textos";

/**
 * AS AÇÕES DA TELA DO OPEN DELIVERY.
 *
 * Cada uma devolve o resultado ao formulário que a chamou: nada vai para o
 * endereço da página. A permissão e a unidade são conferidas no conector
 * (`escopoOd`). Segredo entra e nunca volta; a chave de leitura volta uma
 * única vez, na resposta de quem a criou.
 */
const caminho = "/configuracoes/integracoes/opendelivery";

async function executar(
  operacao: (ctx: ContextoSessao) => Promise<EstadoOd>,
): Promise<EstadoOd> {
  const ctx = await obterContexto();
  if (!ctx)
    return { erro: "Sua sessão expirou. Entre novamente para continuar." };
  let estado: EstadoOd;
  try {
    estado = await operacao(ctx);
  } catch (erro) {
    if (erro instanceof ErroOd) return { erro: erro.message };
    console.error("[opendelivery] Uma ação da tela de configuração falhou.");
    return { erro: ERRO_GENERICO };
  }
  revalidatePath(caminho);
  return estado;
}

const texto = (dados: FormData, nome: string) => {
  const valor = dados.get(nome);
  return typeof valor === "string" ? valor.trim() : "";
};
/** Senha: sem aparar, para não mudar o que a pessoa colou. */
const segredo = (dados: FormData, nome: string) => {
  const valor = dados.get(nome);
  return typeof valor === "string" ? valor : "";
};
/** Número digitado com vírgula ou ponto; vazio não é zero. */
const numero = (valor: string) =>
  valor === "" ? Number.NaN : Number(valor.replace(",", "."));
const id = z.uuid();

export async function salvarLojaAcao(dados: FormData): Promise<EstadoOd> {
  return executar(async (ctx) => {
    const ticket = texto(dados, "ticketMedio");
    const entrada = {
      razaoSocial: texto(dados, "razaoSocial"),
      descricao: texto(dados, "descricao"),
      emails: texto(dados, "emails")
        .split(/[\s,;]+/)
        .filter(Boolean),
      telefoneComercial: texto(dados, "telefoneComercial").replace(
        /[^\d+]/g,
        "",
      ),
      categorias: dados.getAll("categorias").map(String),
      tempoMedioPreparoMinutos: numero(texto(dados, "tempoMedioPreparo")),
      ...(ticket
        ? { ticketMedioCentavos: Math.round(numero(ticket) * 100) }
        : {}),
      endereco: {
        logradouro: texto(dados, "logradouro"),
        numero: texto(dados, "numero"),
        complemento: texto(dados, "complemento"),
        bairro: texto(dados, "bairro"),
        cidade: texto(dados, "cidade"),
        uf: texto(dados, "uf"),
        cep: texto(dados, "cep").replace(/\D/g, ""),
        latitude: numero(texto(dados, "latitude")),
        longitude: numero(texto(dados, "longitude")),
      },
    };
    // Conferido aqui só para dizer QUAL campo revisar, com o nome da tela.
    const lido = esquemaDadosLojaOd.safeParse(entrada);
    if (!lido.success) {
      const problema = lido.error.issues[0];
      const caminhoDoCampo = problema?.path.slice(0, 2).join(".") ?? "";
      const campo =
        CAMPOS_DA_LOJA[caminhoDoCampo] ??
        CAMPOS_DA_LOJA[String(problema?.path[0] ?? "")];
      return {
        erro: campo
          ? `Revise o campo “${campo}”.`
          : "Revise os dados informados.",
      };
    }
    await salvarLojaOd(ctx, lido.data);
    return { ok: "Dados da loja salvos." };
  });
}

export async function criarConexaoAcao(dados: FormData): Promise<EstadoOd> {
  return executar(async (ctx) => {
    const { apiKey } = await criarConexaoOd(ctx, {
      nome: texto(dados, "nome"),
      appId: texto(dados, "appId") || null,
      baseUrl: texto(dados, "baseUrl"),
      authBaseUrl: texto(dados, "authBaseUrl") || null,
      clientId: texto(dados, "clientId"),
      clientSecret: segredo(dados, "clientSecret"),
      usarPolling: dados.get("usarPolling") === "on",
    });
    return { ok: "Aplicativo ligado.", chave: apiKey };
  });
}

export async function alterarConexaoAcao(dados: FormData): Promise<EstadoOd> {
  return executar(async (ctx) => {
    const novoSegredo = segredo(dados, "clientSecret");
    await atualizarConexaoOd(ctx, {
      id: id.parse(texto(dados, "id")),
      nome: texto(dados, "nome"),
      appId: texto(dados, "appId") || null,
      baseUrl: texto(dados, "baseUrl"),
      authBaseUrl: texto(dados, "authBaseUrl") || null,
      clientId: texto(dados, "clientId"),
      ...(novoSegredo ? { clientSecret: novoSegredo } : {}),
      usarPolling: dados.get("usarPolling") === "on",
    });
    return { ok: "Alterações salvas." };
  });
}

export async function mudarSituacaoDaConexaoAcao(
  conexaoId: unknown,
  ativa: unknown,
): Promise<EstadoOd> {
  return executar(async (ctx) => {
    const ligar = z.boolean().parse(ativa);
    await atualizarConexaoOd(ctx, { id: id.parse(conexaoId), ativa: ligar });
    return {
      ok: ligar
        ? "Aplicativo reativado. Os pedidos voltam a entrar."
        : "Aplicativo pausado. Nenhum pedido dele entra até reativar.",
    };
  });
}

export async function trocarChaveAcao(conexaoId: unknown): Promise<EstadoOd> {
  return executar(async (ctx) => {
    const { apiKey } = await trocarApiKeyOd(ctx, id.parse(conexaoId));
    return {
      ok: "Chave nova gerada. A anterior parou de valer.",
      chave: apiKey,
    };
  });
}

export async function removerConexaoAcao(
  conexaoId: unknown,
): Promise<EstadoOd> {
  return executar(async (ctx) => {
    await removerConexaoOd(ctx, id.parse(conexaoId));
    return { ok: "Aplicativo removido." };
  });
}
