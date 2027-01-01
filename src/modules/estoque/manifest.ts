import type { ManifestoDoApp } from "@/core/registry/tipos";

import { PERMISSOES_ESTOQUE } from "./permissoes";

/**
 * Estoque.
 *
 * O App existe para entregar um número: o CMV real do período. Toda a
 * navegação abaixo é o caminho até ele — conta, lança o que entrou, conta de
 * novo. Nada aqui depende do PDV ou de ficha técnica.
 *
 * Exige unidade: estoque somado da rede não existe. Farinha na câmara fria de
 * uma loja não vira pizza na outra, e um CMV de rede sem contagem por loja é
 * um número sem dono.
 */
export const manifestoEstoque: ManifestoDoApp = {
  chave: "estoque",
  nome: "Estoque",
  subtitulo: "Contagem, insumos & CMV",
  icone: "caixa",
  cor: { fundo: "#B45309", frente: "#FFFFFF" },
  area: "operacao",
  rota: "/estoque",
  // Seis destinos, e não um por função. Produção e perdas são movimentos;
  // importar o cadastro é coisa de Insumos; a configuração do CMV mora no CMV.
  // Um item de menu por funcionalidade faria a barra crescer a cada entrega —
  // e quem conta estoque não deveria ter que ler doze opções para achar uma.
  navegacao: [
    { rota: "/estoque", nome: "Visão geral" },
    { rota: "/estoque/contagens", nome: "Contagens" },
    { rota: "/estoque/insumos", nome: "Insumos" },
    { rota: "/estoque/entradas", nome: "Entradas" },
    { rota: "/estoque/movimentos", nome: "Movimentos" },
    { rota: "/estoque/cmv", nome: "CMV", permissao: "estoque.custos" },
  ],
  permissaoParaVer: "estoque.ver",
  permissoes: [...PERMISSOES_ESTOQUE],
  eventosQuePublica: ["nota.lancada", "nota.cancelada", "contagem.fechada"],
  comportamentoNaRede: "exige-unidade",

  emConstrucao: false,
};
