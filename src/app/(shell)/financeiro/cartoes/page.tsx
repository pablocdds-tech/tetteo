import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { ListaDeCartoes } from "@/modules/financeiro/components/cartoes/lista-de-cartoes";
import { listarCartoes } from "@/modules/financeiro/services/cartoes";

/** Os cartões de crédito da unidade e a próxima fatura de cada um. */
export default async function Pagina() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  return (
    <ListaDeCartoes
      dados={await listarCartoes(ctx)}
      unidade={ctx.unidadeAtiva.nome}
    />
  );
}
