import { catalogoCw } from "@/connectors/cardapioweb/schemas";
import { traduzirCatalogoCw } from "@/connectors/cardapioweb/catalogo-externo";
import type { ProdutoExterno } from "@/lib/catalogo-externo";
import { ErroPdv } from "@/modules/pdv/schemas/erro";

const TAMANHO_MAXIMO = 700_000;

/** O arquivo tem o mesmo formato da resposta `GET /catalog` do Cardápio Web. */
export function lerArquivoDeCardapio(texto: unknown): ProdutoExterno[] {
  if (typeof texto === "string" && texto.length <= TAMANHO_MAXIMO) {
    let conteudo: unknown;
    try {
      conteudo = JSON.parse(texto);
    } catch {
      conteudo = null;
    }
    const catalogo = catalogoCw.safeParse(conteudo);
    if (catalogo.success) return traduzirCatalogoCw(catalogo.data);
  }
  throw new ErroPdv(
    "Este não parece ser o arquivo do cardápio do Cardápio Web. Escolha o arquivo .json do cardápio completo.",
  );
}
