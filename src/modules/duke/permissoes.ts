/**
 * AS PERMISSÕES DO DUKE.
 *
 * Uma só. Tê-la é condição para SER o dono do Duke — mas não basta para ver
 * as conversas dele: isso é só do dono, como pessoa. Outro diretor, mesmo com
 * todas as permissões, não abre o Duke de quem já é dono.
 *
 * O manifesto do App (`manifest.ts`) a mostra na tela de papéis; quem decide
 * se a pessoa abre o painel é `services/painel.ts`.
 */

export const PERMISSAO_DUKE = "duke.usar";

export const PERMISSOES_DUKE = [
  {
    chave: PERMISSAO_DUKE,
    descricao: "Ser o dono do Duke: conectar a assinatura e conversar com ele",
  },
] as const;
