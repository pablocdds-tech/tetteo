import { AVISOS } from "../avisos";
import { assuntoVenceu } from "./assunto";

/**
 * O HISTÓRICO DO DUKE, EM NÚMEROS — o que a tela mostra de cada conversa sem
 * abrir as mensagens: quantas perguntas, quais consultas, qual modelo e
 * quanto do plano foi gasto.
 *
 * Tudo aqui é conta sobre o que já está gravado. Nada fala com o banco.
 */

export type MensagemDoHistorico = {
  ordem: number;
  direcao: string;
  tipo: string;
  texto: string | null;
  ferramenta: string | null;
  entrada: string | null;
  ok: boolean | null;
  duracaoMs: number | null;
  modelo: string | null;
  tokensDeEntrada: number | null;
  tokensDeSaida: number | null;
  criadoEm: Date;
};

export type ResumoDaConversa = {
  /** Mensagens do dono: texto, áudio e foto. */
  perguntas: number;
  /** As consultas usadas, sem repetição, na ordem em que apareceram. */
  consultas: string[];
  /** Consultas que falharam. */
  consultasComFalha: number;
  modelos: string[];
  tokensDeEntrada: number;
  tokensDeSaida: number;
  /** Respostas que não vieram do modelo: limite, queda, tipo não lido. */
  avisos: number;
};

const semRepetir = (valores: (string | null)[]): string[] => [
  ...new Set(valores.filter((v): v is string => !!v)),
];

export function resumoDaConversa(
  mensagens: MensagemDoHistorico[],
): ResumoDaConversa {
  const consultas = mensagens.filter((m) => m.tipo === "FERRAMENTA");
  return {
    perguntas: mensagens.filter((m) => m.direcao === "ENTRADA").length,
    consultas: semRepetir(consultas.map((m) => m.ferramenta)),
    consultasComFalha: consultas.filter((m) => m.ok === false).length,
    modelos: semRepetir(mensagens.map((m) => m.modelo)),
    tokensDeEntrada: mensagens.reduce(
      (soma, m) => soma + (m.tokensDeEntrada ?? 0),
      0,
    ),
    tokensDeSaida: mensagens.reduce(
      (soma, m) => soma + (m.tokensDeSaida ?? 0),
      0,
    ),
    avisos: mensagens.filter((m) => m.direcao === "SAIDA" && m.tipo === "AVISO")
      .length,
  };
}

/**
 * O plano está no limite? Vale a ÚLTIMA coisa que o Duke disse ao dono: se
 * foi o aviso do limite, a tela mostra "Limite de uso atingido". A primeira
 * resposta de verdade depois disso apaga o aviso sozinha.
 *
 * O Duke não presume quando o limite volta: a OpenAI não informa o horário.
 */
export function planoNoLimite(
  ultimaSaida: { tipo: string; texto: string | null } | null,
): boolean {
  return (
    ultimaSaida?.tipo === "AVISO" && ultimaSaida.texto === AVISOS.limiteDoPlano
  );
}

const MOTIVOS: Record<string, string> = {
  SILENCIO: "encerrada depois de 3 horas de silêncio",
  PEDIDO: "encerrada a pedido (novo assunto)",
  TAMANHO: "encerrada por ter ficado comprida demais",
};

type Andamento = {
  ultimaMensagemEm: Date;
  encerradaEm: Date | null;
  motivoDoEncerramento: string | null;
};

/**
 * A conversa ainda recebe a próxima mensagem? O encerramento por silêncio só
 * é GRAVADO quando chega a mensagem seguinte: uma conversa sem fim gravado e
 * parada há mais de 3 horas já acabou, só não foi marcada.
 */
export function conversaEmAndamento(conversa: Andamento, agora: Date): boolean {
  return (
    !conversa.encerradaEm && !assuntoVenceu(conversa.ultimaMensagemEm, agora)
  );
}

export function situacaoDaConversa(conversa: Andamento, agora: Date): string {
  if (conversa.encerradaEm) {
    return MOTIVOS[conversa.motivoDoEncerramento ?? ""] ?? "encerrada";
  }
  return conversaEmAndamento(conversa, agora)
    ? "em andamento"
    : "parada há mais de 3 horas";
}

const ROTULOS: Record<string, string> = {
  "ENTRADA:TEXTO": "Você",
  "ENTRADA:AUDIO": "Você, por áudio",
  "ENTRADA:FOTO": "Você, com foto",
  "SAIDA:TEXTO": "Duke",
  "SAIDA:AUDIO": "Duke",
  "SAIDA:AVISO": "Aviso do Duke",
  "INTERNA:FERRAMENTA": "Consulta",
};

/** Quem falou, do jeito que o dono lê. */
export function autorDaMensagem(m: { direcao: string; tipo: string }): string {
  return (
    ROTULOS[`${m.direcao}:${m.tipo}`] ??
    (m.direcao === "ENTRADA" ? "Você" : "Duke")
  );
}
