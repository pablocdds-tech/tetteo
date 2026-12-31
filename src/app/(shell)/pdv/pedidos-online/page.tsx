import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { PedidosOnline } from "@/modules/pdv/components/pedidos-online";
import { consultarConfigOnline } from "@/modules/pdv/services/cardapio-online";
import { listarPedidosOnline } from "@/modules/pdv/services/pedidos-online";
import { aceitarPedidoOnlineAcao } from "./acoes";

export default async function PaginaPedidosOnline() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "pdv.ver") || !pode(ctx, "pdv.vender")) notFound();
  if (!ctx.unidadeAtiva) return null;
  const [pedidos, loja] = await Promise.all([
    listarPedidosOnline(ctx),
    consultarConfigOnline(ctx),
  ]);
  return (
    <PedidosOnline
      key={ctx.unidadeAtiva.id}
      pedidos={pedidos}
      loja={loja}
      endereco={process.env.APP_CARDAPIO_URL?.trim() || null}
      podeOperar={pode(ctx, "pdv.operar")}
      podeConfigurar={pode(ctx, "pdv.configurar")}
      aceitar={aceitarPedidoOnlineAcao}
    />
  );
}
