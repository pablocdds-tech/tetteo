import type { ManifestoDoApp } from "@/core/registry/tipos";

import { PERMISSOES_FINANCEIRO } from "./permissoes";

/** Lançamentos e conciliação por unidade; Inter somente para consulta e baixa. */
export const manifestoFinanceiro: ManifestoDoApp = {
  chave: "financeiro",
  nome: "Financeiro",
  subtitulo: "Caixa, contas & resultado",
  icone: "moeda",
  cor: { fundo: "#14365D", frente: "#FFFFFF" },
  area: "gestao",
  rota: "/financeiro",
  // Poucos destinos. Os cadastros (pessoas, plano de contas, empresas e
  // contas, centros, rateios, transferências, recebimentos do PDV e
  // integrações) moram atrás de "Cadastros"; as rotas deles continuam as
  // mesmas.
  navegacao: [
    { rota: "/financeiro", nome: "Visão geral" },
    { rota: "/financeiro/lancamentos", nome: "Lançamentos" },
    { rota: "/financeiro/conciliacao", nome: "Conciliação" },
    {
      rota: "/financeiro/dre",
      nome: "Resultado (DRE)",
      permissao: "financeiro.resultado",
    },
    { rota: "/financeiro/cadastros", nome: "Cadastros" },
  ],
  permissaoParaVer: "financeiro.ver",
  permissoes: [...PERMISSOES_FINANCEIRO],
  eventosQuePublica: ["conta.criada", "conta.quitada"],
  eventosQueEscuta: [
    "nota.lancada",
    "pedido.recebido",
    "pdv.recebimento_registrado",
    "pdv.venda_cancelada",
  ],
  comportamentoNaRede: "exige-unidade",
};
