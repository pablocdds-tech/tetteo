import type { ManifestoDoApp } from "@/core/registry/tipos";
import { PERMISSOES_LINKS } from "./permissoes";

/**
 * Página de links.
 *
 * O endereço que vai na bio do Instagram: quem chega por lá vê a loja aberta
 * ou fechada, pede, reserva mesa e se candidata a uma vaga. Aqui a equipe edita o
 * que aparece; o cliente entra por outro endereço, sem ver o sistema.
 */
export const manifestoLinks: ManifestoDoApp = {
  chave: "links",
  nome: "Página de links",
  subtitulo: "Link da bio, reservas & vagas",
  icone: "entrada",
  cor: { fundo: "#C2410C", frente: "#FFFFFF" },
  area: "gestao",
  rota: "/pagina-de-links",
  navegacao: [
    { rota: "/pagina-de-links", nome: "Conteúdo" },
    { rota: "/pagina-de-links/numeros", nome: "Números" },
    { rota: "/pagina-de-links/analise", nome: "Análise" },
    {
      rota: "/pagina-de-links/entrega",
      nome: "Tempo de entrega",
      permissao: "links.entrega",
    },
    {
      rota: "/pagina-de-links/reservas",
      nome: "Reservas",
      permissao: "links.reservas",
    },
    {
      rota: "/pagina-de-links/candidaturas",
      nome: "Candidaturas",
      permissao: "links.candidaturas",
    },
    { rota: "/pagina-de-links/sugestoes", nome: "Sugestões" },
    { rota: "/pagina-de-links/conexoes", nome: "Google e Instagram" },
  ],
  permissaoParaVer: "links.ver",
  permissoes: PERMISSOES_LINKS,
  comportamentoNaRede: "exige-unidade",
};
