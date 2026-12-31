import type { Metadata } from "next";
import { FluxoDeReserva } from "@/modules/links/components/pagina/fluxo-de-reserva";
import { TopoSimples } from "@/modules/links/components/pagina/topo-simples";
import { Rascunho } from "../rascunho";

export const metadata: Metadata = { title: "Prévia das reservas" };

export default function Previa() {
  return (
    <Rascunho>
      {(cfg) => (
        <main className="tela sem-barra">
          <TopoSimples cfg={cfg} inicio="/pagina-de-links/previa" />
          <FluxoDeReserva
            cfg={cfg}
            agoraInicial={new Date().toISOString()}
            previa
          />
        </main>
      )}
    </Rascunho>
  );
}
