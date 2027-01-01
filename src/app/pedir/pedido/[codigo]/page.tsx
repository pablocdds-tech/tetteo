import type { Metadata } from "next";
import { AcompanharPedido } from "@/modules/pdv/components/online/acompanhar-pedido";
import { ForaDoAr } from "@/modules/pdv/components/online/fora-do-ar";
import { acompanharPedidoOnline } from "@/modules/pdv/services/pedidos-online";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Seu pedido",
  robots: { index: false, follow: false, nocache: true },
};

export default async function PaginaDoPedido({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = await params;
  const pedido = await acompanharPedidoOnline(codigo);
  return pedido ? (
    <AcompanharPedido
      codigo={codigo}
      inicial={pedido}
      agoraInicial={new Date().toISOString()}
    />
  ) : (
    <ForaDoAr
      titulo="Não achamos este pedido"
      texto="Confira se o link está inteiro. Links de pedidos antigos deixam de abrir depois de 30 dias."
    />
  );
}
