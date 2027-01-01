import { notFound, redirect } from "next/navigation";
import { pedidosDeAplicativoDaEquipe } from "@/app/api/opendelivery/_costura/painel";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { PedidosOnline } from "@/modules/pdv/components/pedidos-online";
import { consultarConfigOnline } from "@/modules/pdv/services/cardapio-online";
import { listarPedidosOnline } from "@/modules/pdv/services/pedidos-online";
import { aceitarPedidoOnlineAcao } from "./acoes";
import { cartoesDeAplicativos } from "./cartoes-aplicativos";
import { PainelAplicativos } from "./painel-aplicativos";

export default async function PaginaPedidosOnline() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "pdv.ver") || !pode(ctx, "pdv.vender")) notFound();
  if (!ctx.unidadeAtiva) return null;
  // As duas primeiras conferem a unidade da sessão; a de aplicativos só é
  // usada depois de elas passarem.
  const [pedidos, loja] = await Promise.all([
    listarPedidosOnline(ctx),
    consultarConfigOnline(ctx),
  ]);
  const aplicativos = await pedidosDeAplicativoDaEquipe({
    organizacaoId: ctx.organizacao.id,
    unidadeId: ctx.unidadeAtiva.id,
  });
  const cartoes = cartoesDeAplicativos(
    aplicativos.pedidos,
    aplicativos.situacoes,
  );
  return (
    <>
      {cartoes.length > 0 && (
        <PainelAplicativos
          key={`aplicativos-${ctx.unidadeAtiva.id}`}
          cartoes={cartoes}
          podeCancelar={pode(ctx, "pdv.cancelar")}
        />
      )}
      <PedidosOnline
        key={ctx.unidadeAtiva.id}
        pedidos={pedidos}
        loja={loja}
        endereco={process.env.APP_CARDAPIO_URL?.trim() || null}
        podeOperar={pode(ctx, "pdv.operar")}
        podeConfigurar={pode(ctx, "pdv.configurar")}
        aceitar={aceitarPedidoOnlineAcao}
      />
    </>
  );
}
