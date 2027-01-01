import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { RastreioDaCompra } from "@/modules/financeiro/components/compras/rastreio-da-compra";
import { rastrearCompra } from "@/modules/financeiro/services/compras";

/** O rastreio de uma compra: documento, itens, parcelas, baixas, histórico. */
export default async function Pagina({
  params,
}: {
  params: Promise<{ notaId: string }>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  const { notaId } = await params;
  const dados = await rastrearCompra(ctx, notaId);
  if (!dados) notFound();
  return <RastreioDaCompra dados={dados} />;
}
