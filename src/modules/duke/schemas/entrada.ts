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

/** Áudio mais comprido que isto não é ouvido (§7.5 do desenho). */
export const LIMITE_DO_AUDIO_SEGUNDOS = 5 * 60;

/** Quantas fotos o Duke lê de uma vez. Passou disso, pede para mandar em partes. */
export const LIMITE_DE_FOTOS = 4;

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
  audio?: { idMensagem: string; segundos: number | null; encaminhado: boolean };
  /** Foto de verdade (JPG, PNG ou WebP). A legenda vem em `texto`. */
  foto?: { idMensagem: string; encaminhada: boolean };
  /** A mensagem que só anuncia um álbum; as fotos chegam à parte. */
  album?: true;
};

/**
 * O que a mensagem traz. O áudio e a foto encaminhados são marcados à parte:
 * a fala, a imagem e a legenda podem ser de outra pessoa, e por isso entram
 * na conversa como dado, não como pedido.
 */
export type ConteudoDaMensagem =
  | "TEXTO"
  | "AUDIO"
  | "AUDIO_ENCAMINHADO"
  | "AUDIO_LONGO"
  | "FOTO"
  | "FOTO_ENCAMINHADA"
  | "NAO_SUPORTADO"
  | "GRANDE_DEMAIS";

/**
 * Como o áudio aparece na conversa, depois de transcrito. As instruções do
 * Duke explicam ao modelo o que cada marca quer dizer.
 */
export const MARCA_DO_AUDIO = "[áudio]";
export const MARCA_DO_AUDIO_ENCAMINHADO = "[áudio encaminhado]";

/**
 * Como a foto aparece na conversa. No turno em que chega, a imagem vai junto;
 * depois, fica só a marca, a legenda e o que o Duke respondeu.
 */
export const MARCA_DA_FOTO = "[foto]";
export const MARCA_DA_FOTO_ENCAMINHADA = "[foto encaminhada]";

/** Os áudios que seguem para a fila, para serem ouvidos pelo trabalhador. */
export const ehAudio = (tipo: string): boolean =>
  tipo === "AUDIO" || tipo === "AUDIO_ENCAMINHADO";

/** As fotos que seguem para a fila, para serem baixadas pelo trabalhador. */
export const ehFoto = (tipo: string): boolean =>
  tipo === "FOTO" || tipo === "FOTO_ENCAMINHADA";

const MARCAS: Record<string, string> = {
  AUDIO: MARCA_DO_AUDIO,
  AUDIO_ENCAMINHADO: MARCA_DO_AUDIO_ENCAMINHADO,
  FOTO: MARCA_DA_FOTO,
  FOTO_ENCAMINHADA: MARCA_DA_FOTO_ENCAMINHADA,
};

/** A marca que acompanha a mensagem na conversa. O texto puro não leva marca. */
export const marcaDoConteudo = (tipo: string): string => MARCAS[tipo] ?? "";

function conteudoDoAudio(
  audio: NonNullable<MensagemRecebida["audio"]>,
): ConteudoDaMensagem {
  if ((audio.segundos ?? 0) > LIMITE_DO_AUDIO_SEGUNDOS) return "AUDIO_LONGO";
  return audio.encaminhado ? "AUDIO_ENCAMINHADO" : "AUDIO";
}

export type Triagem =
  | {
      tipo: "descartar";
      motivo:
        | "outra-instancia"
        | "grupo"
        | "do-proprio-numero"
        | "sem-telefone"
        | "album";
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

  // O anúncio de um álbum não tem conteúdo: as fotos dele chegam em
  // mensagens próprias. Sem isto, o dono receberia o aviso de "não leio".
  if (mensagem.album) return { tipo: "descartar", motivo: "album" };

  const texto = mensagem.texto?.trim() ?? "";
  const grande = texto.length > LIMITE_DO_TEXTO;
  // O áudio é ouvido e a foto é baixada depois, pelo trabalhador. A legenda
  // da foto é texto do dono: segue com ela. Documento, vídeo e figurinha
  // continuam sem leitura.
  const conteudo: ConteudoDaMensagem = mensagem.audio
    ? conteudoDoAudio(mensagem.audio)
    : mensagem.foto
      ? grande
        ? "GRANDE_DEMAIS"
        : mensagem.foto.encaminhada
          ? "FOTO_ENCAMINHADA"
          : "FOTO"
      : mensagem.midia || !texto
        ? "NAO_SUPORTADO"
        : grande
          ? "GRANDE_DEMAIS"
          : "TEXTO";

  return {
    tipo: "mensagem",
    idExterno: mensagem.idMensagem,
    telefone,
    contato: mensagem.remetente,
    conteudo,
    texto: conteudo === "TEXTO" || ehFoto(conteudo) ? texto || null : null,
    recebidaEm: mensagem.recebidaEm ?? null,
  };
}

/** Sem horário atestado, a mensagem conta como antiga: não se arrisca. */
export function ehAntiga(recebidaEm: Date | null, agora: Date): boolean {
  if (!recebidaEm) return true;
  return agora.getTime() - recebidaEm.getTime() > IDADE_MAXIMA_MS;
}
