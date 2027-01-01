/** Tipos do domínio. Nada aqui conhece React, arquivo ou rede. */
import type { ConfiguracaoDeAvisos } from "./avisos";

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
  /** Regras de reserva de mesa. Ausente ou inativa = a loja não aceita reserva pelo site. */
  reservas?: RegrasDeReserva;
};

export type Mesa = {
  id: string;
  lugares: number;
  ambiente?: string;
  /** Mesas que podem ser unidas a esta para grupos maiores. */
  juntaCom?: string[];
};

export type RegrasDeReserva = {
  ativa: boolean;
  mesas: Mesa[];
  /** Tempo médio de ocupação da mesa. */
  duracaoMin: number;
  /** Folga entre uma reserva e a seguinte na mesma mesa. */
  intervaloMin: number;
  /** De quanto em quanto tempo há um horário de chegada. */
  passoMin: number;
  /** Horários de chegada por dia da semana. Sem isto, valem os do salão menos a duração. */
  janelas?: { dia: number; inicio: string; fim: string }[];
  antecedenciaMinMin: number;
  antecedenciaMaxDias: number;
  /** Máximo de pessoas com reserva ao mesmo tempo, somando todas as mesas. */
  limiteSimultaneo?: number;
  /** Acima disto, o grupo é atendido pessoalmente, fora do site. */
  grupoMaximo: number;
  toleranciaMin: number;
  bloqueios?: {
    data: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
  }[];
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

export type Rastreamento = { pixel?: string; ga4?: string; gtm?: string };

/** Um item da vitrine: um prato, combo ou promoção com foto. */
export type Destaque = {
  id: string;
  foto: string;
  titulo: string;
  descricao?: string;
  /** Em centavos. */
  preco?: number;
  /** O preço cheio, riscado. Só vale se for maior que o preço. */
  precoAntes?: number;
  /** Ausente = o link de pedido da primeira loja. */
  link?: string;
  /** Dias da semana em que aparece (0 = domingo). Vazio = todos. */
  dias: number[];
  /** Último dia em que aparece, AAAA-MM-DD. */
  ate?: string;
  oculto?: boolean;
};

export const ICONES_DE_BOTAO = [
  "link",
  "cardapio",
  "whatsapp",
  "mapa",
  "telefone",
  "instagram",
] as const;
/** Um botão livre. Com uma opção, abre direto; com várias, mostra a lista. */
export type BotaoLivre = {
  id: string;
  titulo: string;
  sub?: string;
  icone: (typeof ICONES_DE_BOTAO)[number];
  opcoes: { nome: string; link: string }[];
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
  /** Conteúdo guardado antes destas partes existirem não as tem. */
  /** Códigos públicos das contas de medição. Só carregam se o cliente aceitar. */
  rastreamento?: Rastreamento;
  vitrine?: { titulo: string; itens: Destaque[] };
  botoes?: BotaoLivre[];
  mascote: { nome: string; mensagens: MensagemMascote[] };
  metricas: {
    fonte: "nenhuma" | "demonstracao" | "previsao" | "pedidos";
    /** Fonte "pedidos": a loja medida. Ausente = a primeira. */
    lojaId?: string;
    /** A loja confirmou que dá baixa quando o pedido chega ao cliente. */
    baixaNaEntrega?: boolean;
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
  reservas?: {
    titulo: string;
    sub?: string;
    motivos: string[];
    combinados: string[];
  };
  vagas?: {
    ativa: boolean;
    titulo: string;
    texto?: string;
    cargos: string[];
    turnos: string[];
    /** Texto do consentimento que a pessoa aceita ao enviar. */
    consentimento: string;
  };
  /** Avisos automáticos por WhatsApp: quais estão ligados e os textos próprios. */
  avisos?: ConfiguracaoDeAvisos;
  /** Indica que o conteúdo é de demonstração e não representa dados reais. */
  demonstracao: boolean;
};
