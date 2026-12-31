import type { Metadata } from "next";
import { FluxoDeReserva } from "@/components/FluxoDeReserva";
import { TopoSimples } from "@/components/TopoSimples";
import { agoraDoPedido } from "@/services/armazenamento";
import { FaixaDePrevia } from "@/components/FaixaDePrevia";
import { configuracaoDaPagina } from "@/services/configuracao";
import { sessaoAtual } from "@/services/sessao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reservas" };

export default async function Reservas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = await searchParams;
  const { cfg, previa } = await configuracaoDaPagina(
    p.previa !== undefined,
    p.previa !== undefined ? await sessaoAtual() : null,
  );
  const agora = agoraDoPedido(p.agora);
  return (
    <main className="tela sem-barra">
      {previa && <FaixaDePrevia tema={cfg.tema} />}
      <TopoSimples cfg={cfg} />
      <FluxoDeReserva cfg={cfg} agoraInicial={agora.toISOString()} />
    </main>
  );
}
