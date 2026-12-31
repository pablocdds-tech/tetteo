import type { ManifestoDoApp } from "@/core/registry/tipos";

import { PERMISSAO_DUKE, PERMISSOES_DUKE } from "./permissoes";

/**
 * Duke.
 *
 * O App do dono: a conexão com a assinatura do ChatGPT, o número de WhatsApp,
 * a pausa e o histórico. A conversa não acontece aqui — acontece no WhatsApp.
 *
 * `duke.usar` faz o ícone aparecer, mas não abre o painel: quem abre é só o
 * DONO do Duke. Outro diretor, que tem todas as permissões, vê o ícone e
 * encontra uma tela que não mostra nada do Duke.
 */
export const manifestoDuke: ManifestoDoApp = {
  chave: "duke",
  nome: "Duke",
  subtitulo: "Seu trainee no WhatsApp",
  icone: "pessoa",
  cor: { fundo: "#0E7490", frente: "#FFFFFF" },
  area: "gestao",
  rota: "/duke",
  navegacao: [
    { rota: "/duke", nome: "Painel" },
    { rota: "/duke/historico", nome: "Histórico" },
  ],
  permissaoParaVer: PERMISSAO_DUKE,
  permissoes: [...PERMISSOES_DUKE],
  comportamentoNaRede: "consolida",
};
