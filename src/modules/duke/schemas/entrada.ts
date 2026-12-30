import { ehGrupo, telefoneDoJid } from "@/lib/telefone";

/**
 * A ENTRADA DO DUKE — a triagem de uma mensagem que chegou pelo WhatsApp.
 *
 * Aqui só se decide, sem banco e sem rede, o que a mensagem É: de qual
 * instância veio, de quem, e que tipo de conteúdo traz. Quem confere o
 * segredo, o aparelho pareado, a pausa, a idade e a repetição é a rota, na
 * ordem do desenho (§7.3).
 */

/** Mensagem mais velha que isto é reenvio de uma reconexão: fica ignorada. */
export const IDADE_MAXIMA_MS = 15 * 60_000;

/** Texto acima disto não vai ao modelo. */
export const LIMITE_DO_TEXTO = 6_000;

/** O que o conector entrega de uma mensagem recebida (`messages.upsert`). */
export type MensagemRecebida = {
  instancia: string;
  idMensagem: string;
  deMim: boolean;
  grupo: boolean;
  /** O contato como o WhatsApp atestou. Transitório: só o do dono é guardado. */
  remetente: string;
  texto?: string;
  recebidaEm?: Date | null;
  midia?: { idMensagem: string };
};

export type ConteudoDaMensagem = "TEXTO" | "NAO_SUPORTADO" | "GRANDE_DEMAIS";

export type Triagem =
  | {
      tipo: "descartar";
      motivo:
        "outra-instancia" | "grupo" | "do-proprio-numero" | "sem-telefone";
    }
  | {
      tipo: "mensagem";
      idExterno: string;
      /** E.164 sem "+", com o nono dígito acertado. */
      telefone: string;
      contato: string;
      conteudo: ConteudoDaMensagem;
      texto: string | null;
      recebidaEm: Date | null;
    };

export function triar(mensagem: MensagemRecebida, instancia: string): Triagem {
  if (mensagem.instancia !== instancia) {
    return { tipo: "descartar", motivo: "outra-instancia" };
  }
  if (mensagem.grupo || ehGrupo(mensagem.remetente)) {
    return { tipo: "descartar", motivo: "grupo" };
  }
  if (mensagem.deMim) return { tipo: "descartar", motivo: "do-proprio-numero" };

  // Contato sem telefone atestado (um `@lid` sem número) não é ninguém.
  const telefone = telefoneDoJid(mensagem.remetente);
  if (!telefone) return { tipo: "descartar", motivo: "sem-telefone" };

  const texto = mensagem.texto?.trim() ?? "";
  // Foto e áudio chegam no marco 4. Até lá, o que não é só texto não é lido —
  // inclusive a foto com legenda.
  const conteudo: ConteudoDaMensagem =
    mensagem.midia || !texto
      ? "NAO_SUPORTADO"
      : texto.length > LIMITE_DO_TEXTO
        ? "GRANDE_DEMAIS"
        : "TEXTO";

  return {
    tipo: "mensagem",
    idExterno: mensagem.idMensagem,
    telefone,
    contato: mensagem.remetente,
    conteudo,
    texto: conteudo === "TEXTO" ? texto : null,
    recebidaEm: mensagem.recebidaEm ?? null,
  };
}

/** Sem horário atestado, a mensagem conta como antiga: não se arrisca. */
export function ehAntiga(recebidaEm: Date | null, agora: Date): boolean {
  if (!recebidaEm) return true;
  return agora.getTime() - recebidaEm.getTime() > IDADE_MAXIMA_MS;
}
