/**
 * O OUVIDO — quem transforma um áudio em texto (§8 do desenho).
 *
 * A rota do plano da OpenAI não recebe áudio. Por isso a fala do dono é
 * transcrita fora dela, e o Duke trabalha sobre o texto. O resto do Tetteo só
 * conhece este contrato: trocar de transcritor um dia é escrever outra
 * implementação, sem mexer no Duke.
 *
 * O áudio não é guardado em lugar nenhum: entra, vira texto e é descartado.
 */

export type AudioParaOuvir = {
  bytes: Uint8Array;
  /** O tipo atestado pelos BYTES do arquivo, nunca o que o remetente declarou. */
  tipo: string;
};

/**
 * Por que não deu para ouvir. Nenhum motivo leva texto do provedor: uma
 * resposta de erro pode ecoar a chave ou um pedaço do áudio.
 */
export type FalhaDoOuvido =
  /** Falta a chave ou o nome do modelo no ambiente. */
  | "nao-configurado"
  /** Todas as chaves bateram no limite. */
  | "limite"
  /** Todas as chaves foram recusadas. */
  | "credencial"
  /** O provedor não conseguiu abrir o arquivo. */
  | "audio-invalido"
  /** Grande demais para ir numa chamada só. */
  | "grande-demais"
  /** Fora do ar, sem resposta a tempo ou resposta fora do formato. */
  | "indisponivel";

export type Transcricao =
  | { tipo: "ok"; texto: string; modelo: string; duracaoMs: number }
  /** O áudio foi ouvido, mas não havia fala. */
  | { tipo: "vazio"; modelo: string; duracaoMs: number }
  | { tipo: "falha"; motivo: FalhaDoOuvido };

export interface Ouvido {
  transcrever(audio: AudioParaOuvir): Promise<Transcricao>;
}
