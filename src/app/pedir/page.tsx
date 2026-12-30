import type { Metadata } from "next";
import { cache } from "react";
import { CardapioDoCliente } from "@/modules/pdv/components/online/cardapio-do-cliente";
import { ForaDoAr } from "@/modules/pdv/components/online/fora-do-ar";
import { carregarCardapioPublico } from "@/modules/pdv/services/cardapio-online";

/**
 * O CARDÁPIO DO CLIENTE — aberto, sem login.
 *
 * Só abre no endereço próprio (`APP_CARDAPIO_URL`); quem garante é o
 * `src/proxy.ts`. A pasta chama `pedir` porque `cardapio` já é a ficha técnica.
 */
export const dynamic = "force-dynamic";
const carregar = cache(() => carregarCardapioPublico());

export async function generateMetadata(): Promise<Metadata> {
  const pagina = await carregar();
  if (!pagina) return { title: "Cardápio" };
  const title = `${pagina.loja.nome} | Cardápio e pedidos`;
  const description = "Monte o seu pedido para entrega ou retirada.";
  const foto = pagina.cardapio.destaques.find((d) => d.foto)?.foto;
  return {
    metadataBase: process.env.APP_CARDAPIO_URL
      ? new URL(process.env.APP_CARDAPIO_URL)
      : undefined,
    title,
    description,
    icons: pagina.loja.logo ? `/foto/${pagina.loja.logo}` : undefined,
    openGraph: {
      title,
      description,
      locale: "pt_BR",
      type: "website",
      images: foto ? [`/foto/${foto}`] : undefined,
    },
  };
}

export default async function PaginaDoCardapio() {
  const pagina = await carregar();
  return pagina ? <CardapioDoCliente pagina={pagina} /> : <ForaDoAr />;
}
