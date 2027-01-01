import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { AvisoUnidade } from "@/modules/financeiro/components/aviso-unidade";
import { NotasDeEntrada } from "@/modules/financeiro/components/compras/notas-de-entrada";
import { listarNotasDeEntrada } from "@/modules/financeiro/services/compras";
import { consultarFinanceiro } from "@/modules/financeiro/services/integrado";

/** As notas lançadas no Estoque e a situação financeira de cada uma. */
export default async function Pagina() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "financeiro.ver")) notFound();
  if (!ctx.unidadeAtiva) return <AvisoUnidade acao="Abrir o financeiro" />;
  const dados = await listarNotasDeEntrada(ctx);
  // Os cadastros do formulário só para quem pode lançar.
  const base = dados.podeLancar ? await consultarFinanceiro(ctx, {}) : null;
  return (
    <NotasDeEntrada
      dados={dados}
      unidade={ctx.unidadeAtiva.nome}
      formulario={
        base && {
          hoje: base.hoje,
          empresas: base.empresas.map((e) => ({ id: e.id, nome: e.nome })),
          pessoas: base.pessoas.map((p) => ({
            id: p.id,
            nome: p.nome,
            categoriaId: p.categoriaId,
            operacaoPadrao: p.operacaoPadrao,
            ativa: p.ativa,
          })),
          planos: base.planos.map((p) => ({
            id: p.id,
            nome: p.nome,
            codigo: p.codigo,
            tipo: p.tipo,
          })),
          centros: base.centros.map((c) => ({ id: c.id, nome: c.nome })),
          regrasDeRateio: base.regrasDeRateio.map((r) => ({
            id: r.id,
            nome: r.nome,
          })),
          diretor: ctx.ehDiretor,
        }
      }
    />
  );
}
