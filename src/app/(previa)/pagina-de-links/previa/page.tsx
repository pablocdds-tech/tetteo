import type { Metadata } from "next";
import { PaginaDeLinks } from "@/modules/links/components/pagina/pagina-de-links";
import { Rascunho } from "./rascunho";

export const metadata: Metadata = { title: "Prévia da página de links" };

export default function Previa() {
  return (
    <Rascunho>
      {(cfg) => (
        <PaginaDeLinks
          cfg={cfg}
          agoraInicial={new Date().toISOString()}
          metricasIniciais={{}}
          previa
        />
      )}
    </Rascunho>
  );
}
