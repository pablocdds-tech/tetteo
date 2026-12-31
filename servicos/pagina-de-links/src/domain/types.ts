/** Tipos do domínio. Nada aqui conhece React, arquivo ou rede. */

/** "HH:MM" em 24 h. Quando `fecha` é menor ou igual a `abre`, o intervalo termina no dia seguinte. */
export type Intervalo = { abre: string; fecha: string };

export type Servico = "salao" | "delivery" | "retirada";

/** Horário de um dia da semana (0 = domingo). Serviço ausente = não funciona nesse dia. */
export type HorarioDia = { dia: number } & Partial<
  Record<Servico, Intervalo[]>
>;

/** Exceção em uma data: fechado o dia todo, ou um horário diferente do semanal. */
export type DataEspecial = {
  data: string; // AAAA-MM-DD, no fuso da loja
  tipo: "fechado" | "horario";
  mensagem?: string;
} & Partial<Record<Servico, Intervalo[]>>;

export type Pausa = { ativa: boolean; ate?: string; mensagem?: string };

export type CanalPedido = {
  tipo: "cardapioweb" | "ifood" | "whatsapp" | "outro";
  url: string;
};

export type Loja = {
  id: string;
  nome: string;
  regiao?: string;
  foto?: string;
  selo?: string;
  inauguracao?: number;
  servicos: string[];
  nota?: number;
  avaliacoes?: number;
  fusoHorario: string;
  horarios: HorarioDia[];
  datasEspeciais?: DataEspecial[];
  pausa?: Pausa;
  canais: {
    pedido?: CanalPedido;
    mapa?: string;
    whatsapp?: { numero: string; mensagem?: string };
  };
  /** Chave da loja na fonte de indicadores ao vivo. */
  chaveMetricas?: string;
};

export type Avaliacao = {
  id: string;
  lojaId?: string;
  autor: string;
  nota?: number;
  texto: string;
  data?: string; // ISO
  ordem?: number;
  atualizadoEm?: string;
};

export type PostInstagram = { imagem: string; link: string; legenda?: string };

export type GatilhoMascote = "inicio" | "secao" | "loja_aberta";

export type MensagemMascote = {
  id: string;
  texto: string;
  gatilho: GatilhoMascote;
  /** Para gatilho "secao": lojas, avaliacoes, instagram. */
  secao?: string;
  /** Restringe a mensagem a uma loja. */
  lojaId?: string;
  prioridade?: number;
  duracaoMs?: number;
  /** Intervalo mínimo para repetir. Ausente = uma vez por visita. */
  repeticaoMinMs?: number;
  horario?: { de: string; ate: string };
  dataInicio?: string;
  dataFim?: string;
  acao?: "abrir_menu" | "ir_para_lojas";
};

export type Tema = {
  fundo: string;
  fundoEscuro: string;
  destaque: string;
  destaqueEscuro?: string;
};

export type ConfiguracaoDoSite = {
  marca: { nome: string; slogan?: string; logo?: string };
  tema: Tema;
  heroi?: { foto?: string; titulo?: string; destaque?: string; frase?: string };
  textos: {
    chamada: string;
    tituloLojas: string;
    tituloAvaliacoes: string;
    subAvaliacoes?: string;
    tituloInstagram: string;
  };
  redes: { instagram?: string };
  apoio: {
    trabalhe?: { titulo: string; sub?: string; link: string };
    reserva?: { titulo: string; sub?: string; link?: string };
    sugestoes?: { mostrar: boolean; titulo: string; sub?: string };
    sac?: { titulo: string; sub?: string; link: string };
  };
  barraFixa: boolean;
  diasFechados: string[];
  lojas: Loja[];
  avaliacoes: Avaliacao[];
  instagram: PostInstagram[];
  mascote: { nome: string; mensagens: MensagemMascote[] };
  metricas: {
    fonte: "nenhuma" | "demonstracao" | "previsao";
    intervaloMs: number;
    /** Usado pelas fontes "demonstracao" e "previsao". */
    valores?: Record<
      string,
      {
        cozinhaMin: number;
        entregaMin?: number;
        casaMin?: number;
        ultimoMin?: number;
      }
    >;
  };
  /** Indica que o conteúdo é de demonstração e não representa dados reais. */
  demonstracao: boolean;
};
