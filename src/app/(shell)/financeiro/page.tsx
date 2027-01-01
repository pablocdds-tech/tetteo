import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { CartaoDeCmv } from "@/modules/financeiro/components/cmv/cartao-de-cmv";
import { VisaoGeral } from "@/modules/financeiro/components/visao-geral/visao-geral";
import { cmvParaOFinanceiro } from "@/modules/financeiro/services/cmv";
import { consultarVisaoGeral } from "@/modules/financeiro/services/visao-geral";

/** A página inicial do Financeiro. O perímetro (empresa) mora no endereço. */
export default async function Pagina({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  const { empresaId } = await searchParams;
  // O CMV só é LIDO para quem pode ver resultado. Ele é da loja inteira —
  // não muda com a empresa escolhida no perímetro.
  const podeVerResultado = pode(ctx, "financeiro.resultado");
  const [dados, painel] = await Promise.all([
    consultarVisaoGeral(ctx, {
      empresaId: typeof empresaId === "string" ? empresaId : "",
    }),
    podeVerResultado ? cmvParaOFinanceiro(ctx) : null,
  ]);
  const verNoEstoque = pode(ctx, "estoque.ver") && pode(ctx, "estoque.custos");
  return (
    <VisaoGeral
      dados={dados}
      cmv={
        painel && (
          <CartaoDeCmv
            titulo="CMV do mês"
            periodo={painel.mesAtual}
            href={verNoEstoque ? "/estoque/cmv?ver=mes#conta" : undefined}
          />
        )
      }
    />
  );
}
