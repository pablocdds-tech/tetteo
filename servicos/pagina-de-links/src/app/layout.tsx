import type { Metadata, Viewport } from "next";
import { Fredoka, Nunito } from "next/font/google";
import type { CSSProperties } from "react";
import { carregarConfiguracao } from "@/services/configuracao";
import "@/styles/tokens.css";
import "@/styles/links.css";
import "@/styles/formularios.css";

const titulo = Fredoka({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--fonte-titulo",
  display: "swap",
});
const corpo = Nunito({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--fonte-texto",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const cfg = await carregarConfiguracao();
  return {
    title: `${cfg.marca.nome}${cfg.marca.slogan ? ` · ${cfg.marca.slogan}` : ""}`,
    description: `${cfg.marca.nome}: pedido, localização e contato.`,
    robots: cfg.demonstracao ? { index: false, follow: false } : undefined,
  };
}

export async function generateViewport(): Promise<Viewport> {
  const cfg = await carregarConfiguracao();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: cfg.tema.fundoEscuro,
  };
}

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { tema } = await carregarConfiguracao();
  const estilo = {
    "--cor-fundo-cartao-base": tema.fundo,
    "--cor-fundo": tema.fundoEscuro,
    "--cor-destaque": tema.destaque,
    ...(tema.destaqueEscuro
      ? { "--cor-destaque-escuro": tema.destaqueEscuro }
      : {}),
  } as CSSProperties;
  return (
    <html
      lang="pt-BR"
      className={`${titulo.variable} ${corpo.variable}`}
      style={estilo}
    >
      <body>{children}</body>
    </html>
  );
}
