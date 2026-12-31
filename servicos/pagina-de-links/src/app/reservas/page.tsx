import type { Metadata } from "next";
import { FluxoDeReserva } from "@/components/FluxoDeReserva";
import { TopoSimples } from "@/components/TopoSimples";
import { agoraDoPedido } from "@/services/armazenamento";
import { carregarConfiguracao } from "@/services/configuracao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reservas" };

export default async function Reservas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const cfg = await carregarConfiguracao();
  const agora = agoraDoPedido((await searchParams).agora);
  return (
    <main className="tela sem-barra">
      <TopoSimples cfg={cfg} />
      <FluxoDeReserva cfg={cfg} agoraInicial={agora.toISOString()} />
    </main>
  );
}
