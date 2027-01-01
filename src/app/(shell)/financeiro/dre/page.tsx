import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { CartaoDeCmv } from "@/modules/financeiro/components/cmv/cartao-de-cmv";
import { CascataDoResultado } from "@/modules/financeiro/components/dre/cascata-do-resultado";
import { cmvDaCompetencia, paraADre } from "@/modules/financeiro/services/cmv";
import { consultarDre } from "@/modules/financeiro/services/dre";

/**
 * O resultado por competência. Período (padrão: o mês atual) e empresa moram
 * no endereço.
 *
 * O CMV da linha vem da fonte única (`server/cmv`), para o MESMO período de
 * competência da tela. É da loja inteira: com uma empresa escolhida no
 * perímetro, o custo continua sendo o da loja — a tela avisa.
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
  const texto = (v: string | string[] | undefined) =>
    typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
  const dados = await consultarDre(ctx, {
    de: texto(f.de),
    ate: texto(f.ate),
    empresaId: typeof f.empresaId === "string" ? f.empresaId : "",
  });
  const cmv = await cmvDaCompetencia(ctx, dados.periodo.de, dados.periodo.ate);
  const verNoEstoque = pode(ctx, "estoque.ver") && pode(ctx, "estoque.custos");
  return (
    <CascataDoResultado
      dados={dados}
      cmv={paraADre(cmv)}
      cmvDetalhe={
        <CartaoDeCmv
          titulo="CMV do período"
          periodo={cmv}
          // A DRE soma em reais; o cartão compara em centavos.
          receitaDaDre={Math.round(dados.atual.receitaBruta * 100)}
          href={
            verNoEstoque
              ? `/estoque/cmv?de=${dados.periodo.de}&ate=${dados.periodo.ate}#conta`
              : undefined
          }
        />
      }
    />
  );
}
