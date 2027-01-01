import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { IndiceDeCadastros } from "@/modules/financeiro/components/indice-de-cadastros";

export default async function Pagina() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  return (
    <IndiceDeCadastros
      unidade={ctx.unidadeAtiva.nome}
      diretor={ctx.ehDiretor}
      resultado={pode(ctx, "financeiro.resultado")}
    />
  );
}
