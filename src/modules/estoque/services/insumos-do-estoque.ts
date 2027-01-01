import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emCustoExato, emMilesimos } from "@/lib/exato";
import { db } from "@/server/db";

import { exigirUnidade } from "./contagens";

/**
 * OS INSUMOS, DO JEITO QUE AS TELAS DE LANÇAMENTO PRECISAM.
 *
 * Produção, perda e rotina começam pela mesma pergunta — "qual produto?" — e
 * a resposta é uma busca por digitação sobre esta lista. Ela sai daqui uma
 * vez, já com o que a tela mostra ao lado do nome: a unidade, o saldo em cada
 * lugar e, só para quem pode ver dinheiro, o custo.
 *
 * O cadastro do insumo é do Cardápio; o Estoque só LÊ. Um App não importa de
 * outro, então a leitura vai direto à tabela, com o escopo da organização.
 */
export type InsumoParaEscolher = {
  id: string;
  nome: string;
  categoria: string | null;
  /** KG, G, L, ML ou UN — a unidade em que o saldo é guardado. */
  unidade: "KG" | "G" | "L" | "ML" | "UN";
  /** Como a loja chama a unidade ("pct", "bisnaga"), quando chama. */
  rotulo: string;
  /** Custo médio (4 casas). `null` para quem não tem `estoque.custos`. */
  custoExato: number | null;
  /** Saldo por lugar, em milésimos. Lugar ausente = nunca houve posição. */
  saldos: Record<string, number>;
};

export async function listarInsumosParaEscolher(
  contexto: ContextoSessao,
): Promise<InsumoParaEscolher[]> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const verCustos = pode(contexto, "estoque.custos");

  const [insumos, posicoes] = await Promise.all([
    db.insumo.findMany({
      where: {
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
        ativo: true,
      },
      select: {
        id: true,
        nome: true,
        categoria: true,
        unidadeMedida: true,
        unidadeRotulo: true,
        custoMedio: true,
      },
      orderBy: { nome: "asc" },
    }),
    db.posicaoEstoque.findMany({
      where: { unidadeId: unidade.id },
      select: { insumoId: true, localId: true, quantidade: true },
    }),
  ]);

  const saldos = new Map<string, Record<string, number>>();
  for (const p of posicoes) {
    const doInsumo = saldos.get(p.insumoId) ?? {};
    doInsumo[p.localId] = emMilesimos(p.quantidade);
    saldos.set(p.insumoId, doInsumo);
  }

  return insumos.map((i) => ({
    id: i.id,
    nome: i.nome,
    categoria: i.categoria,
    unidade: i.unidadeMedida,
    rotulo: i.unidadeRotulo ?? i.unidadeMedida,
    custoExato: verCustos ? emCustoExato(i.custoMedio) : null,
    saldos: saldos.get(i.id) ?? {},
  }));
}
