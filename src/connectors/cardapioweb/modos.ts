/**
 * Modos de operação e capacidades da integração, por unidade e ambiente.
 *
 * O modo é o teto: uma capacidade ligada só vale se o modo a permite. Assim,
 * voltar para OBSERVAÇÃO desliga tudo que escreve fora do Tetteo sem apagar
 * as escolhas feitas.
 */
export const MODOS_CW = [
  "OBSERVACAO",
  "GESTAO",
  "ASSISTIDA",
  "PDV_PRINCIPAL",
] as const;
export type ModoCw = (typeof MODOS_CW)[number];
export const MODO_PADRAO_CW: ModoCw = "OBSERVACAO";

export const CAPACIDADES_CW = [
  "receberPedidos",
  "publicarNoPdv",
  "importarHistorico",
  "importarCatalogo",
  "sincronizarPagamentos",
  "sincronizarEntregadores",
  "enviarPedidos",
  "sincronizarStatus",
  "aceitarAutomaticamente",
  "alimentarFinanceiro",
  "movimentarEstoque",
  "imprimirPedidos",
] as const;
export type CapacidadeCw = (typeof CAPACIDADES_CW)[number];
export type CapacidadesCw = Record<CapacidadeCw, boolean>;

type Definicao = {
  nome: string;
  descricao: string;
  /** Primeiro modo em que a capacidade pode ser ligada. */
  apartirDe: ModoCw;
  /** Altera algo fora do Tetteo (pedido, status ou entregador remoto). */
  escreveNoFornecedor: boolean;
  /** `false`: a regra existe, mas o efeito ainda não foi construído. */
  disponivel: boolean;
};

export const DEFINICOES_CW: Record<CapacidadeCw, Definicao> = {
  receberPedidos: {
    nome: "Receber pedidos",
    descricao:
      "Grava os pedidos da Cardápio Web no Tetteo por webhook e consulta.",
    apartirDe: "OBSERVACAO",
    escreveNoFornecedor: false,
    disponivel: true,
  },
  publicarNoPdv: {
    nome: "Mostrar na gestão de pedidos",
    descricao: "Os pedidos recebidos aparecem em PDV › Gestão de pedidos.",
    apartirDe: "GESTAO",
    escreveNoFornecedor: false,
    disponivel: true,
  },
  importarHistorico: {
    nome: "Importar histórico",
    descricao: "Permite trazer pedidos concluídos e cancelados de um período.",
    apartirDe: "OBSERVACAO",
    escreveNoFornecedor: false,
    disponivel: true,
  },
  importarCatalogo: {
    nome: "Ler o catálogo",
    descricao: "Lê categorias, produtos e complementos para o de-para.",
    apartirDe: "OBSERVACAO",
    escreveNoFornecedor: false,
    disponivel: true,
  },
  sincronizarPagamentos: {
    nome: "Ler formas de pagamento",
    descricao: "Lê as formas de pagamento da loja para o de-para.",
    apartirDe: "OBSERVACAO",
    escreveNoFornecedor: false,
    disponivel: true,
  },
  sincronizarEntregadores: {
    nome: "Informar o entregador",
    descricao:
      "Informa à Cardápio Web o entregador dos pedidos enviados (só com OAuth).",
    apartirDe: "ASSISTIDA",
    escreveNoFornecedor: true,
    disponivel: true,
  },
  enviarPedidos: {
    nome: "Enviar pedidos",
    descricao: "Envia à Cardápio Web os pedidos criados no Tetteo.",
    apartirDe: "ASSISTIDA",
    escreveNoFornecedor: true,
    disponivel: true,
  },
  sincronizarStatus: {
    nome: "Sincronizar status",
    descricao: "Informa à Cardápio Web o andamento dos pedidos.",
    apartirDe: "ASSISTIDA",
    escreveNoFornecedor: true,
    disponivel: true,
  },
  aceitarAutomaticamente: {
    nome: "Aceitar automaticamente",
    descricao: "Aceita na Cardápio Web os pedidos que chegam aguardando.",
    apartirDe: "ASSISTIDA",
    escreveNoFornecedor: true,
    disponivel: true,
  },
  alimentarFinanceiro: {
    nome: "Alimentar o financeiro",
    descricao:
      "Gera recebíveis a partir dos pedidos. Depende de definir qual sistema registra a venda.",
    apartirDe: "GESTAO",
    escreveNoFornecedor: false,
    disponivel: false,
  },
  movimentarEstoque: {
    nome: "Movimentar o estoque",
    descricao: "Baixa o estoque pelos pedidos recebidos, conforme o de-para.",
    apartirDe: "PDV_PRINCIPAL",
    escreveNoFornecedor: false,
    disponivel: false,
  },
  imprimirPedidos: {
    nome: "Imprimir pedidos",
    descricao: "Imprime no Tetteo as comandas dos pedidos recebidos.",
    apartirDe: "PDV_PRINCIPAL",
    escreveNoFornecedor: false,
    disponivel: false,
  },
};

export const NOMES_MODO_CW: Record<ModoCw, { nome: string; resumo: string }> = {
  OBSERVACAO: {
    nome: "Observação",
    resumo:
      "Só lê e registra para comparação. Não altera a Cardápio Web nem a operação.",
  },
  GESTAO: {
    nome: "Gestão",
    resumo:
      "Importa pedidos para relatórios e conferência. A Saipos continua como PDV.",
  },
  ASSISTIDA: {
    nome: "Operação assistida",
    resumo:
      "Permite enviar pedidos e informar status, cada um ligado separadamente.",
  },
  PDV_PRINCIPAL: {
    nome: "PDV principal",
    resumo:
      "O Tetteo assume a operação; a Cardápio Web fica como canal integrado.",
  },
};

export const CAPACIDADES_PADRAO_CW: CapacidadesCw = {
  receberPedidos: true,
  publicarNoPdv: false,
  importarHistorico: true,
  importarCatalogo: true,
  sincronizarPagamentos: true,
  sincronizarEntregadores: false,
  enviarPedidos: false,
  sincronizarStatus: false,
  aceitarAutomaticamente: false,
  alimentarFinanceiro: false,
  movimentarEstoque: false,
  imprimirPedidos: false,
};

export function modoCw(valor: unknown): ModoCw {
  return (MODOS_CW as readonly unknown[]).includes(valor)
    ? (valor as ModoCw)
    : MODO_PADRAO_CW;
}
export function modoPermiteCw(modo: ModoCw, capacidade: CapacidadeCw) {
  return (
    MODOS_CW.indexOf(modo) >=
    MODOS_CW.indexOf(DEFINICOES_CW[capacidade].apartirDe)
  );
}

/** Lê o que está gravado, ignorando chaves estranhas e valores não booleanos. */
export function capacidadesGravadasCw(valor: unknown): CapacidadesCw {
  const origem =
    valor && typeof valor === "object" && !Array.isArray(valor)
      ? (valor as Record<string, unknown>)
      : {};
  const saida = { ...CAPACIDADES_PADRAO_CW };
  for (const chave of CAPACIDADES_CW)
    if (typeof origem[chave] === "boolean") saida[chave] = origem[chave];
  return saida;
}

/** O que vale de fato: ligada, permitida pelo modo e já construída. */
export function capacidadesEfetivasCw(
  modo: ModoCw,
  gravadas: CapacidadesCw,
): CapacidadesCw {
  const saida = { ...gravadas };
  for (const chave of CAPACIDADES_CW)
    saida[chave] =
      gravadas[chave] &&
      modoPermiteCw(modo, chave) &&
      DEFINICOES_CW[chave].disponivel &&
      // Aceitar sozinho não faz sentido sem poder informar status.
      (chave !== "aceitarAutomaticamente" || gravadas.sincronizarStatus);
  return saida;
}

export function podeCw(
  configuracao: { modo: unknown; capacidades: unknown } | null | undefined,
  capacidade: CapacidadeCw,
) {
  const modo = modoCw(configuracao?.modo);
  return capacidadesEfetivasCw(
    modo,
    capacidadesGravadasCw(configuracao?.capacidades),
  )[capacidade];
}
