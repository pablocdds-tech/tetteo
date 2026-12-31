import type { Metadata } from "next";
import { FluxoDeReserva } from "@/modules/links/components/pagina/fluxo-de-reserva";
import { PaginaInterna } from "../pagina-interna";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reservas" };

export default function Pagina() {
  return (
    <PaginaInterna>
      {(cfg) => (
        <FluxoDeReserva cfg={cfg} agoraInicial={new Date().toISOString()} />
      )}
    </PaginaInterna>
  );
}
