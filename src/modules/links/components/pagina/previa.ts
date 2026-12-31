import type { ConfiguracaoDoSite } from "../../pagina/types";

const RAIZ = "/pagina-de-links/previa";

/**
 * O rascunho pronto para abrir no endereço da equipe: a foto ainda é privada e
 * vem com a sessão, e os caminhos da própria página continuam dentro da prévia.
 */
export const paraPrevia = (cfg: ConfiguracaoDoSite) =>
  JSON.parse(
    JSON.stringify(cfg)
      .replaceAll('"/foto/', '"/api/arquivos/')
      .replaceAll('"/reservas"', `"${RAIZ}/reservas"`)
      .replaceAll('"/trabalhe"', `"${RAIZ}/trabalhe"`),
  ) as ConfiguracaoDoSite;
