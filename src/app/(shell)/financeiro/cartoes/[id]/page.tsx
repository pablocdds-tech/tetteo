import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { FaturaDoCartao } from "@/modules/financeiro/components/cartoes/fatura-do-cartao";
import { consultarCartao } from "@/modules/financeiro/services/cartoes";

/**
 * Um cartão: as faturas e, da fatura escolhida (`?fatura=AAAA-MM`, no
 * endereço para dar para voltar e compartilhar), as compras e os pagamentos.
 */
export default async function Pagina({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  const { id } = await params;
  const { fatura } = await searchParams;
  const dados = await consultarCartao(
    ctx,
    id,
    typeof fatura === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(fatura)
      ? fatura
      : undefined,
  );
  if (!dados) notFound();
  return <FaturaDoCartao dados={dados} unidade={ctx.unidadeAtiva.nome} />;
}
