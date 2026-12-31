import { LIMITES_DO_CICLO, type DesfechoDoCiclo } from "@/server/agente/ciclo";

import { LIMITE_DE_FOTOS } from "./schemas/entrada";

/**
 * OS AVISOS FIXOS DO DUKE — o que ele diz quando NÃO é o modelo que responde.
 *
 * São os textos da tabela de erros do desenho (§14). Nenhum deles é escrito
 * pela IA, e nenhum leva o Duke a trocar de motor ou a usar uma API paga: ele
 * avisa e para.
 */

export const ENDERECO_DE_USO = "https://chatgpt.com/settings/usage";

export const AVISOS = {
  limiteDoPlano: `Limite de uso do seu plano atingido. Veja em ${ENDERECO_DE_USO}`,
  indisponivel: "A OpenAI não respondeu agora. Tente de novo em instantes.",
  naoElegivel:
    "A OpenAI recusou este acesso para a sua conta (política ou região).",
  problemaInterno: "Tive um problema interno.",
  conexaoCaiu:
    "Minha conexão com o ChatGPT caiu. É preciso entrar de novo no Tetteo.",
  incompleta: "Não consegui terminar a resposta. Pergunte de novo.",
  rodadas: `Parei: precisei de mais de ${LIMITES_DO_CICLO.rodadas} consultas para responder. Pergunte de um jeito mais direto.`,
  tempo: `Parei: a resposta passou de ${LIMITES_DO_CICLO.tempoMs / 60_000} minutos. Tente de novo ou pergunte algo mais simples.`,
  conversaGrande:
    "Esta conversa ficou comprida demais. Comecei um assunto novo: pergunte de novo.",
  semModelo: "Ainda não há um modelo escolhido para o Duke.",
  semAcesso: "O dono do Duke não tem mais acesso a esta organização.",
  semUnidadePadrao:
    "A unidade padrão do Duke não está mais disponível para o dono. Escolha outra.",
  pareado: "Pronto: este aparelho agora fala com o Duke.",
  novoAssunto: "Assunto novo. Pode perguntar.",
  teto: "Chegamos ao limite de mensagens desta hora. Volto a responder quando a hora virar.",
  tipoNaoLido:
    "Ainda não leio esse tipo de mensagem. Pode escrever, mandar um áudio ou uma foto?",
  audioFalhou: "Não consegui ouvir o áudio agora. Pode escrever?",
  audioVazio: "Não entendi o que foi dito no áudio. Pode repetir ou escrever?",
  audioLongo:
    "Esse áudio é comprido demais para mim: ouço até 5 minutos. Pode mandar em partes ou escrever?",
  audioNaoAceito:
    "Não consegui abrir esse áudio. Ouço nota de voz, MP3, M4A ou WAV de até 12 MB.",
  fotoFalhou: "Não consegui abrir a foto agora. Pode mandar de novo?",
  fotoNaoAceita:
    "Não consegui abrir essa foto. Leio JPG, PNG ou WebP de até 5 MB.",
  fotosDemais: `Leio até ${LIMITE_DE_FOTOS} fotos por vez. Pode mandar de novo, em partes?`,
  fotoNaoLida:
    "O modelo escolhido para o Duke não leu a foto. Pode descrever por escrito?",
  mensagemGrande: "Essa mensagem é grande demais para mim. Pode resumir?",
  falhaAoResponder:
    "Tive um problema e não consegui responder. Pergunte de novo.",
} as const;

/**
 * O motor lança, fora do contrato dele, os erros da renovação da credencial.
 * São lidos pelo NOME: assim este arquivo não importa o banco.
 */
function avisoDaCausa(causa: unknown): string {
  const nome = causa instanceof Error ? causa.name : "";
  if (nome === "ConexaoPrecisaEntrar" || nome === "SemConexao") {
    return AVISOS.conexaoCaiu;
  }
  if (nome === "OpenAiIndisponivel") return AVISOS.indisponivel;
  return AVISOS.problemaInterno;
}

/** O que o dono lê no fim de um ciclo: a resposta do modelo ou o aviso fixo. */
export function textoDoDesfecho(desfecho: DesfechoDoCiclo): string {
  if (desfecho.tipo === "resposta") return desfecho.texto;
  if (desfecho.tipo === "limite") {
    return desfecho.limite === "rodadas" ? AVISOS.rodadas : AVISOS.tempo;
  }
  if (desfecho.tipo === "conversa-grande") return AVISOS.conversaGrande;
  if (desfecho.tipo === "interrompido") return avisoDaCausa(desfecho.causa);

  switch (desfecho.falha) {
    case "limite-do-plano":
      return AVISOS.limiteDoPlano;
    case "indisponivel":
      return AVISOS.indisponivel;
    case "nao-elegivel":
      return AVISOS.naoElegivel;
    case "acesso-recusado":
      return AVISOS.conexaoCaiu;
    case "resposta-incompleta":
      return AVISOS.incompleta;
    case "capacidade-nao-suportada":
    case "defeito":
      return AVISOS.problemaInterno;
  }
}
