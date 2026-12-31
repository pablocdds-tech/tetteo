import { Fredoka, Nunito } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import type { Tema } from "../../pagina/types";
import "./pagina-de-links.css";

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

/** As cores e letras da pizzaria, presas a este bloco. */
export function Moldura({
  tema,
  recorte = false,
  children,
}: {
  tema?: Tema;
  /** Um pedaço da página dentro de uma tela da equipe. */
  recorte?: boolean;
  children: ReactNode;
}) {
  const cores = tema && {
    "--cor-fundo-cartao-base": tema.fundo,
    "--cor-fundo": tema.fundoEscuro,
    "--cor-destaque": tema.destaque,
    ...(tema.destaqueEscuro && {
      "--cor-destaque-escuro": tema.destaqueEscuro,
    }),
  };
  return (
    <div
      className={["pl", recorte && "recorte", titulo.variable, corpo.variable]
        .filter(Boolean)
        .join(" ")}
      style={cores as CSSProperties | undefined}
    >
      {children}
    </div>
  );
}
