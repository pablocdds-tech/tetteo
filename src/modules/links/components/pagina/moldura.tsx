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
  children,
}: {
  tema?: Tema;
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
      className={["pl", titulo.variable, corpo.variable].join(" ")}
      style={cores as CSSProperties | undefined}
    >
      {children}
    </div>
  );
}
