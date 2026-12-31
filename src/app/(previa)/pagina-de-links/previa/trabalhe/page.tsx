import type { Metadata } from "next";
import { FormularioDeVagas } from "@/modules/links/components/pagina/formulario-de-vagas";
import { TopoSimples } from "@/modules/links/components/pagina/topo-simples";
import { Rascunho } from "../rascunho";

export const metadata: Metadata = { title: "Prévia das vagas" };

export default function Previa() {
  return (
    <Rascunho>
      {(cfg) => (
        <main className="tela sem-barra">
          <TopoSimples cfg={cfg} inicio="/pagina-de-links/previa" />
          <FormularioDeVagas cfg={cfg} previa />
        </main>
      )}
    </Rascunho>
  );
}
