import { redirect } from "next/navigation";

import { obterContexto } from "@/core/sessao/contexto";
import { FrenteDeCaixa } from "@/modules/pdv/components/frente-de-caixa";
import { dadosNovoPedido } from "../_novo-pedido/dados";

export default async function PaginaNovoPedidoPdv() {
  const contexto = await obterContexto();
  if (!contexto) redirect("/login");
  if (!contexto.unidadeAtiva) return null;
  return (
    <FrenteDeCaixa
      key={contexto.unidadeAtiva.id}
      {...await dadosNovoPedido(contexto, contexto.unidadeAtiva)}
    />
  );
}
