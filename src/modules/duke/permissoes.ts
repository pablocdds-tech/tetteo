/**
 * AS PERMISSÕES DO DUKE.
 *
 * Uma só. Tê-la é condição para SER o dono do Duke — mas não basta para ver
 * as conversas dele: isso é só do dono, como pessoa. Outro diretor, mesmo com
 * todas as permissões, não abre o Duke de quem já é dono.
 *
 * (O manifesto do App, que mostra esta permissão na tela de papéis, chega com
 * a tela do Duke.)
 */

export const PERMISSAO_DUKE = "duke.usar";

export const PERMISSOES_DUKE = [
  {
    chave: PERMISSAO_DUKE,
    descricao: "Ser o dono do Duke: conectar a assinatura e conversar com ele",
  },
] as const;
