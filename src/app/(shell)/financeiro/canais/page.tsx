import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { MargemPorCanalTela } from "@/modules/financeiro/components/canais/margem-por-canal";
import { consultarMargemPorCanal } from "@/modules/financeiro/services/canais";

/**
 * Margem por canal de venda. O período (padrão: o mês atual) mora no
 * endereço. Exige ver o resultado, como a DRE.
 */
export default async function Pagina({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver") || !pode(ctx, "financeiro.resultado"))
    notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  const f = await searchParams;
  const dia = (v: string | string[] | undefined) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  const dados = await consultarMargemPorCanal(ctx, {
    de: dia(f.de),
    ate: dia(f.ate),
  });
  return <MargemPorCanalTela dados={dados} />;
}
