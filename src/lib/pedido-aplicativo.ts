/**
 * O CONTRATO ENTRE O PDV E QUALQUER APLICATIVO DE PEDIDOS.
 *
 * Conector não importa módulo e módulo não importa conector. Estes tipos são o
 * que os dois lados enxergam: o PDV entrega o cardápio neste formato e recebe o
 * pedido neste formato, sem saber de qual padrão ele veio.
 */

export type OpcaoParaAplicativos = {
  id: string;
  nome: string;
  precoCentavos: number;
  descricao: string;
  /** Identificador do arquivo da foto na vitrine, ou nulo. */
  foto: string | null;
  emFalta: boolean;
};
export type GrupoParaAplicativos = {
  id: string;
  nome: string;
  minimo: number;
  maximo: number;
  calculo: "SOMA" | "MEDIA";
  opcoes: OpcaoParaAplicativos[];
};
export type ProdutoParaAplicativos = {
  id: string;
  nome: string;
  descricao: string;
  foto: string | null;
  /** Preço do produto sem nenhuma opção. */
  baseCentavos: number;
  emFalta: boolean;
  grupos: GrupoParaAplicativos[];
};
export type CardapioParaAplicativos = {
  loja: {
    nome: string;
    whatsapp: string;
    aceitaEntrega: boolean;
    aceitaRetirada: boolean;
    minimoCentavos: number;
    retiradaMinutos: number;
    /** Sete dias, de domingo (0) a sábado (6), no fuso da unidade. */
    horarios: { aberto: boolean; abre: string; fecha: string }[];
    /** Dias fechados, "AAAA-MM-DD". */
    fechamentos: string[];
    /** Pausada agora pela equipe: não é para receber pedido. */
    pausada: boolean;
    logo: string | null;
    fusoHorario: string;
  };
  categorias: { nome: string; produtos: ProdutoParaAplicativos[] }[];
  /** A mudança mais recente de qualquer parte do cardápio. */
  atualizadoEm: string;
};

export type FormaDoAplicativo = "PIX" | "CREDITO" | "DEBITO" | "DINHEIRO";
export type PedidoDeAplicativo = {
  /** UUID estável do pedido: repetir a entrega não cria duas vendas. */
  chave: string;
  /** Nome do aplicativo, como a equipe cadastrou. */
  origem: string;
  /** Número que o cliente vê no aplicativo. */
  numeroOrigem: string;
  modalidade: "ENTREGA" | "RETIRADA";
  cliente: { nome: string; telefone: string };
  entrega?: {
    endereco: {
      logradouro: string;
      numero: string;
      complemento: string;
      bairro: string;
      cidade: string;
      uf: string;
      cep: string;
      referencia: string;
    };
    freteCentavos: number;
    prazoMinutos: number;
  };
  itens: {
    produtoId: string;
    quantidade: number;
    opcoes: string[];
    observacao: string;
  }[];
  /** Soma dos itens como o aplicativo cobrou, antes de taxas e descontos. */
  itensCentavos: number;
  /** Taxas que não são frete: serviço, gorjeta, pedido mínimo. */
  outrasTaxasCentavos: number;
  descontoCentavos: number;
  /** O que o cliente pagou ou vai pagar, no total. */
  totalCentavos: number;
  pagamento: {
    pagoCentavos: number;
    pendenteCentavos: number;
    /** A forma do PDV mais próxima da que o aplicativo informou. */
    forma: FormaDoAplicativo;
    /** A forma como o aplicativo a descreveu, para a observação. */
    descricao: string;
    trocoParaCentavos: number | null;
  };
  observacao: string;
};
export type ResultadoPedidoDeAplicativo =
  | { ok: true; vendaId: string; numero: number }
  /** `motivo` é mostrado à equipe; nunca leva dado do cliente. */
  | { ok: false; motivo: string };

/** Situação operacional de uma venda, para devolver o andamento ao aplicativo. */
export type SituacaoDaVenda = {
  vendaId: string;
  status:
    | "AGENDADO"
    | "COZINHA"
    | "AGUARDANDO_COLETA"
    | "SAIU_ENTREGA"
    | "ENTREGUE"
    | "CANCELADO";
  motivoCancelamento: string | null;
};
