import type { Metadata, Viewport } from "next";
import { cache } from "react";
import { Moldura } from "@/modules/links/components/pagina/moldura";
import { PaginaDeLinks } from "@/modules/links/components/pagina/pagina-de-links";
import {
  entregaDaPagina,
  paginaNoAr,
  paraOCliente,
  temposDaPagina,
} from "@/modules/links/services/publico";
import {
  googleDaPagina,
  postsDaConta,
} from "@/modules/links/services/conexoes";
import { ForaDoAr } from "./pagina-interna";

/**
 * A PÁGINA DO LINK DA BIO — aberta, sem login.
 *
 * Só abre no endereço próprio (`APP_LINKS_URL`); quem garante é o
 * `src/proxy.ts`. A tela da equipe fica em `/pagina-de-links`.
 */
export const dynamic = "force-dynamic";
const carregar = cache(() => paginaNoAr());

export async function generateMetadata(): Promise<Metadata> {
  const pagina = await carregar();
  if (!pagina) return { title: "Página fora do ar", robots: { index: false } };
  const { marca, heroi, demonstracao } = pagina.cfg;
  const title = [marca.nome, marca.slogan].filter(Boolean).join(" · ");
  const description = `${marca.nome}: pedido, localização e contato.`;
  return {
    metadataBase: process.env.APP_LINKS_URL
      ? new URL(process.env.APP_LINKS_URL)
      : undefined,
    title,
    description,
    icons: marca.logo,
    robots: demonstracao ? { index: false, follow: false } : undefined,
    openGraph: {
      title,
      description,
      locale: "pt_BR",
      type: "website",
      images: heroi?.foto ? [heroi.foto] : undefined,
    },
  };
}
export async function generateViewport(): Promise<Viewport> {
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: (await carregar())?.cfg.tema.fundoEscuro,
  };
}

export default async function Bio() {
  const pagina = await carregar();
  if (!pagina) return <ForaDoAr />;
  const [posts, google] = await Promise.all([
    postsDaConta(pagina),
    googleDaPagina(pagina),
  ]);
  const cfg = paraOCliente(pagina.cfg);
  return (
    <Moldura tema={pagina.cfg.tema}>
      <PaginaDeLinks
        cfg={posts ? { ...cfg, instagram: posts } : cfg}
        google={google}
        agoraInicial={new Date().toISOString()}
        entregaInicial={entregaDaPagina(pagina)}
        metricasIniciais={await temposDaPagina(pagina, pagina.cfg)}
      />
    </Moldura>
  );
}
