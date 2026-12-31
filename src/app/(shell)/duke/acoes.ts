"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ligarNumero } from "@/app/api/duke/_costura/numero";
import { provedorDoAmbiente } from "@/app/api/duke/_costura/provedor";
import { contextoDeFundo, obterContexto } from "@/core/sessao/contexto";
import {
  canalDaConexao,
  contasParticularesDoDono,
  definirUnidadePadrao,
  pausarCanal,
} from "@/modules/duke/services/canal";
import { modeloDaConexao } from "@/modules/duke/services/modelo";
import { acessoAoDuke } from "@/modules/duke/services/painel";
import {
  gerarCodigoDePareamento,
  revogarPareamento,
} from "@/modules/duke/services/pareamento";
import {
  marcarAvisoDoPlanoVisto,
  type ConexaoDoDuke,
} from "@/server/ia/chatgpt-plano/conexao";
import { desconectarConexao } from "@/server/ia/chatgpt-plano/desconexao";

/**
 * AS AÇÕES DA TELA DO DUKE.
 *
 * Toda ação começa conferindo, pela sessão, que quem clicou é o DONO do Duke.
 * Ter `duke.usar` não basta: outro diretor leva a recusa, sem saber mais nada.
 *
 * O que volta para o navegador é uma frase. Nunca token, segredo do webhook
 * ou telefone inteiro. O código de pareamento volta uma vez, para o dono
 * enviar pelo WhatsApp, e não fica em endereço nenhum.
 *
 * O log diz o que aconteceu, sem conteúdo.
 */

export type Retorno = {
  ok: boolean;
  mensagem: string;
  codigo?: string;
  validoAte?: string;
} | null;

const CAMINHO = "/duke";

const feito = (mensagem = ""): NonNullable<Retorno> => ({
  ok: true,
  mensagem,
});
const falhou = (mensagem: string): NonNullable<Retorno> => ({
  ok: false,
  mensagem,
});
const SO_O_DONO = falhou("Só o dono do Duke pode fazer isso.");
const SEM_NUMERO = falhou("O Duke ainda não tem um número ligado.");

async function conexaoDoDono(): Promise<ConexaoDoDuke | null> {
  const sessao = await obterContexto();
  if (!sessao) redirect("/login");
  const acesso = await acessoAoDuke(sessao);
  return acesso.tipo === "dono" ? acesso.conexao : null;
}

export async function entendiAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  await marcarAvisoDoPlanoVisto(conexao.id);
  revalidatePath(CAMINHO);
  return feito();
}

export async function escolherModeloAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const pedido = String(dados.get("modelo") ?? "").trim();
  if (!pedido || pedido.length > 120) return falhou("Escolha um modelo.");

  const resultado = await modeloDaConexao(conexao, pedido);
  revalidatePath(CAMINHO);
  if (resultado.ok) {
    if (resultado.mudou) console.info("[duke] modelo escolhido pela tela");
    return feito("Modelo salvo.");
  }
  if (resultado.status === 422) {
    return falhou("Esse modelo não está na lista da sua conta.");
  }
  if (resultado.status === 409) {
    return falhou("A conexão com o ChatGPT precisa de um novo login.");
  }
  return falhou("A OpenAI não devolveu a lista de modelos agora.");
}

export async function desconectarAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const resultado = await desconectarConexao(conexao.id);
  revalidatePath(CAMINHO);
  if (resultado.tipo === "desconectada") {
    console.info(
      `[duke] desconectado pela tela (${
        resultado.revogada ? "sessão revogada" : "revogação não confirmada"
      })`,
    );
  }
  if (resultado.tipo === "mudou") {
    return falhou(
      "A conexão mudou enquanto eu desconectava. Confira a situação e, se ainda quiser, desconecte de novo.",
    );
  }
  // O que ficou (e o que fazer se a OpenAI não confirmou) a tela mostra.
  return feito();
}

export async function pausarAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const pausado = dados.get("pausar") === "1";
  await pausarCanal(canal, pausado);
  console.info(`[duke] ${pausado ? "pausado" : "retomado"}`);
  revalidatePath(CAMINHO);
  return feito(
    pausado
      ? "Pausado: o Duke não lê nem responde."
      : "Retomado: o Duke voltou a ler e responder.",
  );
}

export async function unidadeAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;

  const pedido = String(dados.get("unidade") ?? "").trim();
  if (!pedido) {
    await definirUnidadePadrao(canal.id, null);
    revalidatePath(CAMINHO);
    return feito("Sem unidade padrão.");
  }
  // A unidade vem de um campo do navegador: só vale se o dono a enxerga.
  const fundo = await contextoDeFundo(conexao.usuarioId, null);
  const unidade = fundo?.unidadesVisiveis.find((u) => u.id === pedido);
  if (!unidade) {
    return falhou("Essa unidade não está entre as que você enxerga.");
  }
  await definirUnidadePadrao(canal.id, unidade.id);
  revalidatePath(CAMINHO);
  return feito(`Unidade padrão: ${unidade.nome}.`);
}

export async function gerarCodigoAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const { codigo, validoAte } = await gerarCodigoDePareamento(canal.id);
  console.info("[duke] código de pareamento gerado");
  return { ok: true, mensagem: "", codigo, validoAte: validoAte.toISOString() };
}

export async function desparearAcao(): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;
  const canal = await canalDaConexao(conexao);
  if (!canal) return SEM_NUMERO;
  const revogados = await revogarPareamento(canal.id);
  if (revogados > 0) console.info("[duke] aparelho despareado");
  revalidatePath(CAMINHO);
  return feito();
}

export async function ligarNumeroAcao(
  _anterior: Retorno,
  dados: FormData,
): Promise<Retorno> {
  const conexao = await conexaoDoDono();
  if (!conexao) return SO_O_DONO;

  // Pela tela, o número só sai de uma conta particular do próprio dono.
  const pedido = String(dados.get("instancia") ?? "").trim();
  const contas = await contasParticularesDoDono(
    conexao.organizacaoId,
    conexao.usuarioId,
  );
  const conta = contas.find((c) => c.instancia === pedido);
  if (!conta) return falhou("Escolha de qual conta o número vem.");

  const ligacao = await ligarNumero({
    conexao,
    instancia: conta.instancia,
    substituir: dados.get("substituir") === "on",
    provedor: provedorDoAmbiente(),
    env: process.env,
  });
  revalidatePath(CAMINHO);
  if (!ligacao.ok) {
    const motivo = ligacao.erro
      .replace("repita confirmando a troca", "marque a confirmação da troca")
      .replace("repita o comando", "tente de novo");
    return falhou(`Não foi possível ligar o número: ${motivo}.`);
  }
  return feito("Número ligado ao Duke. Agora pareie o seu aparelho.");
}
