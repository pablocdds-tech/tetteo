/**
 * OS CONTRATOS DO AGENTE.
 *
 * O ciclo do agente não sabe qual IA está por trás: ele fala com um `Motor`.
 * Hoje existe um, o da assinatura do ChatGPT do dono. O agente de clientes
 * terá outro, pago por uso. Trocar o motor não muda o ciclo.
 *
 * Tudo aqui é formato. Nenhuma regra, nenhuma rede.
 */

/** Áudio e vídeo não existem neste tipo de propósito: a rota não aceita. */
export type ParteDoUsuario =
  | { tipo: "texto"; texto: string }
  | {
      tipo: "imagem";
      mime: "image/jpeg" | "image/png" | "image/webp";
      base64: string;
    };

export type ItemDeEntrada =
  | { tipo: "usuario"; partes: ParteDoUsuario[] }
  /**
   * O que o modelo devolveu num passo anterior, EXATAMENTE como veio. Sem
   * guardar estado na OpenAI (`store: false`), é devolvendo todos os itens —
   * inclusive o raciocínio cifrado — que a conversa continua.
   */
  | { tipo: "saida-do-modelo"; itens: unknown[] }
  | { tipo: "resultado-de-ferramenta"; chamadaId: string; saida: string };

export type DefinicaoDeFerramenta = {
  nome: string;
  descricao: string;
  /** JSON Schema da entrada. */
  parametros: Record<string, unknown>;
};

export type ChamadaDeFerramenta = {
  chamadaId: string;
  nome: string;
  /** O agrupamento que a OpenAI informar para a chamada, quando informar. */
  espaco: string | null;
  /** JSON em texto, como o modelo mandou. Quem confere é o ciclo. */
  argumentos: string;
};

export type RespostaDoMotor = {
  texto: string;
  chamadas: ChamadaDeFerramenta[];
  itensDeSaida: unknown[];
  modelo: string;
  consumo: { entrada: number; saida: number };
};

export type PedidoAoMotor = {
  instrucoes: string;
  entrada: ItemDeEntrada[];
  ferramentas: DefinicaoDeFerramenta[];
  sinal?: AbortSignal;
};

export interface Motor {
  responder(pedido: PedidoAoMotor): Promise<RespostaDoMotor>;
}

export type TipoDeFalha =
  | "limite-do-plano"
  | "indisponivel"
  | "nao-elegivel"
  | "capacidade-nao-suportada"
  | "acesso-recusado"
  | "resposta-incompleta"
  | "defeito";

/**
 * Tudo o que o motor tem a dizer quando não respondeu. `detalhe` é um código
 * curto para o log — nunca um token, nunca o corpo da resposta.
 */
export class FalhaDoMotor extends Error {
  constructor(
    readonly tipo: TipoDeFalha,
    readonly detalhe: string,
  ) {
    super(`motor: ${tipo} (${detalhe})`);
    this.name = "FalhaDoMotor";
  }
}
