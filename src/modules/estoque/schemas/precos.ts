import { custoUnitarioDe, dividir } from "@/lib/exato";

/**
 * QUANTO O PREÇO DE COMPRA MUDOU.
 *
 * Funções puras. O preço é sempre por unidade-base (por kg, por unidade):
 * uma caixa de 10 kg e um saco de 5 kg só se comparam assim.
 *
 * A comparação é entre a ÚLTIMA compra e a ANTERIOR a ela, de qualquer
 * fornecedor. Comparar com a média esconderia a alta que acabou de chegar.
 */

export type CompraDoInsumo = {
  notaId: string;
  recebidaEm: Date;
  /** Desempata duas notas do mesmo dia. */
  lancadaEm: Date | null;
  fornecedor: string;
  numero: string | null;
  milesimos: number;
  centavos: number;
  /** Por unidade-base, em 4 casas. */
  custoExato: number;
};

/**
 * Junta as linhas de uma mesma nota: o insumo que veio em dois itens (uma
 * caixa fechada e um pedaço) foi comprado uma vez, pelo preço médio dos dois.
 * Da compra mais recente para a mais antiga.
 */
export function agruparCompras(
  linhas: Omit<CompraDoInsumo, "custoExato">[],
): CompraDoInsumo[] {
  const porNota = new Map<string, Omit<CompraDoInsumo, "custoExato">>();
  for (const linha of linhas) {
    const atual = porNota.get(linha.notaId);
    if (!atual) porNota.set(linha.notaId, { ...linha });
    else {
      atual.milesimos += linha.milesimos;
      atual.centavos += linha.centavos;
    }
  }
  return [...porNota.values()]
    .flatMap((compra) => {
      // Brinde e bonificação entram com valor zero. Não são preço: fariam a
      // compra seguinte parecer uma alta infinita.
      if (compra.milesimos <= 0 || compra.centavos <= 0) return [];
      const custoExato = custoUnitarioDe(compra.centavos, compra.milesimos);
      return custoExato === null ? [] : [{ ...compra, custoExato }];
    })
    .sort(
      (a, b) =>
        b.recebidaEm.getTime() - a.recebidaEm.getTime() ||
        (b.lancadaEm?.getTime() ?? 0) - (a.lancadaEm?.getTime() ?? 0),
    );
}

export type Variacao = {
  ultima: CompraDoInsumo;
  anterior: CompraDoInsumo;
  /** Em pontos-base: 1578 = subiu 15,78%; negativo = caiu. */
  bps: number;
  /** Quanto a última compra custou a mais (ou a menos) por causa do preço. */
  impactoCentavos: number;
};

/** `null` com menos de duas compras: sem par, não há variação. */
export function variacaoDePreco(compras: CompraDoInsumo[]): Variacao | null {
  const [ultima, anterior] = compras;
  if (!ultima || !anterior || anterior.custoExato <= 0) return null;
  const diferenca = ultima.custoExato - anterior.custoExato;
  return {
    ultima,
    anterior,
    bps: Number(
      dividir(BigInt(diferenca) * 10_000n, BigInt(anterior.custoExato)),
    ),
    impactoCentavos: Number(
      dividir(BigInt(ultima.milesimos) * BigInt(diferenca), 100_000n),
    ),
  };
}
