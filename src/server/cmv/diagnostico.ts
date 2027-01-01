import {
  custoUnitarioDe,
  fatia,
  pontosBase,
  valorDaQuantidade,
} from "@/lib/exato";

import type { ApuracaoDoPeriodo } from "./consulta";

/**
 * POR QUE O CMV MUDOU.
 *
 * Compara um período com o anterior e diz o que os DADOS sustentam — nada
 * além disso. Três graus de certeza, e a tela mostra qual é qual:
 *
 *   FATO       está registrado: o preço de compra subiu, a perda lançada
 *              aumentou, tantos itens ficaram sem contagem.
 *   INDÍCIO    os números apontam, mas há mais de uma explicação possível: o
 *              consumo de um item cresceu mais do que a venda.
 *   HIPÓTESE   algo que costuma causar o que se vê, e que os dados não
 *              permitem confirmar: nota que não foi lançada, venda que ainda
 *              não sincronizou.
 *
 * O QUE ESTA FUNÇÃO NUNCA FAZ: apontar pessoa. Divergência de estoque não é
 * furto até alguém provar — pode ser consumo sem baixa, conversão errada,
 * contagem trocada. O diagnóstico fala de insumos, notas e contagens.
 *
 * E o que sobra sem explicação aparece COMO sobra. Distribuir o resíduo entre
 * as causas conhecidas para a conta "fechar" seria inventar causa.
 */

export type GrauDeCerteza = "FATO" | "INDICIO" | "HIPOTESE";

export type Achado = {
  grau: GrauDeCerteza;
  titulo: string;
  detalhe: string;
  /** Quanto isso pesou no CMV, em centavos. Positivo = encareceu. `null` = não dá para medir. */
  impactoCentavos: number | null;
  acao: { rotulo: string; rota: string } | null;
};

export type Diagnostico = {
  /** Há período anterior com percentual para comparar. */
  comparavel: boolean;
  /** Percentual atual − anterior, em pontos-base. */
  variacaoBps: number | null;
  /**
   * Quanto o CMV ficou acima (ou abaixo) do que seria se o percentual do
   * período anterior tivesse se repetido sobre a receita de agora.
   */
  variacaoCentavos: number | null;
  achados: Achado[];
  /** Soma dos impactos medidos (só FATOS). */
  explicadoCentavos: number;
  /** O que a variação tem e os fatos não explicam. */
  residualCentavos: number | null;
};

const MINIMO_DE_PRECO_BPS = 300; // 3%: abaixo disso é ruído de arredondamento de nota
const MINIMO_DE_CONSUMO_BPS = 1500; // 15%

const moeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const pct = (bps: number) =>
  (Math.abs(bps) / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

export function diagnosticarCmv(
  atual: ApuracaoDoPeriodo,
  anterior: ApuracaoDoPeriodo | null,
  contexto: { vendasSincronizadasAte: string | null } = {
    vendasSincronizadasAte: null,
  },
): Diagnostico {
  const achados: Achado[] = [];
  const pAtual = atual.indicador.percentualBps;
  const pAnterior = anterior?.indicador.percentualBps ?? null;
  const comparavel = pAtual !== null && pAnterior !== null;

  const variacaoBps = comparavel ? pAtual - pAnterior : null;
  const variacaoCentavos =
    comparavel && atual.apuracao.cmv !== null && atual.receita.centavos !== null
      ? atual.apuracao.cmv - fatia(atual.receita.centavos, pAnterior)
      : null;

  // ---- FATO: preço de compra ----
  if (anterior) {
    const antes = new Map(anterior.apuracao.linhas.map((l) => [l.insumoId, l]));
    const altas: Achado[] = [];
    for (const linha of atual.apuracao.linhas) {
      const a = antes.get(linha.insumoId);
      if (!a) continue;
      const custoAgora = custoUnitarioDe(
        linha.comprasLiquidas.centavos,
        linha.comprasLiquidas.milesimos,
      );
      const custoAntes = custoUnitarioDe(
        a.comprasLiquidas.centavos,
        a.comprasLiquidas.milesimos,
      );
      if (!custoAgora || !custoAntes || custoAgora <= 0 || custoAntes <= 0)
        continue;
      if (linha.comprasLiquidas.milesimos <= 0) continue;

      const variacao =
        pontosBase(Math.abs(custoAgora - custoAntes), custoAntes) ?? 0;
      if (variacao < MINIMO_DE_PRECO_BPS) continue;
      const subiu = custoAgora > custoAntes;
      const impacto = valorDaQuantidade(
        linha.comprasLiquidas.milesimos,
        custoAgora - custoAntes,
      );
      altas.push({
        grau: "FATO",
        titulo: `O custo de compra de ${linha.nome} ${subiu ? "subiu" : "caiu"} ${pct(variacao)}%`,
        detalhe: `De ${moeda(Math.round(custoAntes / 100))} para ${moeda(Math.round(custoAgora / 100))} por ${linha.unidade.toLowerCase()}, nas notas dos dois períodos. Sobre o que foi comprado agora, ${subiu ? "são" : "são menos"} ${moeda(Math.abs(impacto))}.`,
        impactoCentavos: impacto,
        acao: { rotulo: "Ver entradas", rota: "/estoque/entradas" },
      });
    }
    altas.sort(
      (x, y) => Math.abs(y.impactoCentavos!) - Math.abs(x.impactoCentavos!),
    );
    achados.push(...altas.slice(0, 5));
  }

  // ---- FATO: perdas registradas ----
  const perdasAgora =
    atual.apuracao.saidas.perdas + atual.apuracao.saidas.quebras;
  const perdasAntes = anterior
    ? anterior.apuracao.saidas.perdas + anterior.apuracao.saidas.quebras
    : null;
  if (perdasAgora > 0) {
    const diferenca = perdasAntes === null ? null : perdasAgora - perdasAntes;
    achados.push({
      grau: "FATO",
      titulo: `${moeda(perdasAgora)} em perdas e quebras registradas`,
      detalhe:
        diferenca === null
          ? "Já estão dentro do CMV. Não há período anterior para comparar."
          : diferenca > 0
            ? `${moeda(diferenca)} a mais que no período anterior. Já estão dentro do CMV.`
            : `${moeda(-diferenca)} a menos que no período anterior. Já estão dentro do CMV.`,
      impactoCentavos: diferenca,
      acao: { rotulo: "Ver perdas", rota: "/estoque/perdas" },
    });
  }

  // ---- FATO: o que a contagem achou ----
  if (atual.ajustes.faltas > 0 || atual.ajustes.sobras > 0) {
    achados.push({
      grau: "FATO",
      titulo: `As contagens acharam ${moeda(atual.ajustes.faltas)} a menos e ${moeda(atual.ajustes.sobras)} a mais que o sistema`,
      detalhe:
        "É a soma dos ajustes aplicados no período. Diferença de contagem não é perda comprovada: pode ser consumo sem baixa, nota atrasada ou unidade trocada.",
      impactoCentavos: null,
      acao: { rotulo: "Ver contagens", rota: "/estoque/contagens" },
    });
  }

  // ---- FATO: o que não foi medido ----
  if (
    atual.apuracao.itens.semContagem > 0 &&
    atual.apuracao.tipo !== "INDISPONIVEL"
  ) {
    achados.push({
      grau: "FATO",
      titulo: `${atual.apuracao.itens.semContagem} ${atual.apuracao.itens.semContagem === 1 ? "item ficou" : "itens ficaram"} sem contagem numa das viradas`,
      detalhe: `${moeda(atual.apuracao.consumoEstimado)} do CMV foram supostos iguais ao que entrou. Se o estoque desses itens cresceu ou encolheu, o número real é outro.`,
      impactoCentavos: null,
      acao: { rotulo: "Contar", rota: "/estoque/contagens" },
    });
  }

  // ---- FATO: descontos ----
  if (anterior && atual.receita.descontos > anterior.receita.descontos) {
    achados.push({
      grau: "FATO",
      titulo: `Os descontos concedidos subiram para ${moeda(atual.receita.descontos)}`,
      detalhe: `Eram ${moeda(anterior.receita.descontos)}. Desconto diminui a receita sem diminuir o custo, e por isso eleva o percentual.`,
      impactoCentavos: null,
      acao: null,
    });
  }

  // ---- INDÍCIO: consumo que cresceu mais que a venda ----
  if (anterior && atual.receita.centavos && anterior.receita.centavos) {
    const crescimentoDaVenda =
      ((atual.receita.centavos - anterior.receita.centavos) * 10_000) /
      anterior.receita.centavos;
    const antes = new Map(anterior.apuracao.linhas.map((l) => [l.insumoId, l]));
    const indicios: Achado[] = [];
    for (const linha of atual.apuracao.linhas) {
      const a = antes.get(linha.insumoId);
      if (!a || linha.consumoMilesimos === null || a.consumoMilesimos === null)
        continue;
      if (
        a.consumoMilesimos <= 0 ||
        linha.consumoMilesimos <= a.consumoMilesimos
      )
        continue;
      const crescimento =
        ((linha.consumoMilesimos - a.consumoMilesimos) * 10_000) /
        a.consumoMilesimos;
      if (crescimento - crescimentoDaVenda < MINIMO_DE_CONSUMO_BPS) continue;
      const aMais = linha.consumoMilesimos - a.consumoMilesimos;
      const custo = custoUnitarioDe(
        linha.consumoCentavos,
        linha.consumoMilesimos,
      );
      indicios.push({
        grau: "INDICIO",
        titulo: `O consumo de ${linha.nome} cresceu ${pct(crescimento)}%, e a venda ${crescimentoDaVenda >= 0 ? "cresceu" : "caiu"} ${pct(crescimentoDaVenda)}%`,
        detalhe: `Saíram ${(aMais / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${linha.unidade.toLowerCase()} a mais que no período anterior. Pode ser mudança no que foi vendido, gramagem maior, rendimento menor ou erro de contagem.`,
        impactoCentavos: custo ? valorDaQuantidade(aMais, custo) : null,
        acao: {
          rotulo: "Ver movimentos",
          rota: `/estoque/movimentos?insumo=${linha.insumoId}`,
        },
      });
    }
    indicios.sort(
      (x, y) => (y.impactoCentavos ?? 0) - (x.impactoCentavos ?? 0),
    );
    achados.push(...indicios.slice(0, 5));
  }

  // ---- INDÍCIO: real contra teórico ----
  const t = atual.teorico;
  if (
    t.percentualBps !== null &&
    pAtual !== null &&
    (t.coberturaBps ?? 0) >= 8000 &&
    atual.apuracao.tipo === "REAL"
  ) {
    const distancia = pAtual - t.percentualBps;
    if (Math.abs(distancia) >= 200) {
      achados.push({
        grau: "INDICIO",
        titulo: `O CMV real está ${pct(distancia)} ${distancia > 0 ? "pontos acima" : "pontos abaixo"} do teórico`,
        detalhe:
          distancia > 0
            ? "Saiu mais mercadoria do que as fichas técnicas previam para o que foi vendido: porção maior que a ficha, perda sem registro, ou ficha desatualizada."
            : "Saiu menos do que as fichas previam: ficha superestimada ou venda sem baixa correspondente.",
        impactoCentavos:
          atual.receita.centavos === null
            ? null
            : fatia(atual.receita.centavos, distancia),
        acao: null,
      });
    }
  }

  // ---- HIPÓTESES ----
  if (atual.apuracao.suspeitas.length > 0) {
    achados.push({
      grau: "HIPOTESE",
      titulo: "Pode haver nota de compra sem lançar",
      detalhe: `${atual.apuracao.suspeitas.length} ${atual.apuracao.suspeitas.length === 1 ? "item terminou" : "itens terminaram"} o período com mais estoque do que o começo e as compras explicam (${atual.apuracao.suspeitas
        .slice(0, 3)
        .map((s) => s.nome)
        .join(
          ", ",
        )}). Enquanto isso não for resolvido, o CMV está abaixo do real.`,
      impactoCentavos: null,
      acao: { rotulo: "Ver entradas", rota: "/estoque/entradas" },
    });
  }
  if (
    contexto.vendasSincronizadasAte &&
    contexto.vendasSincronizadasAte < atual.periodo.fim &&
    atual.receita.porOrigem.some((o) => o.origem === "SAIPOS")
  ) {
    achados.push({
      grau: "HIPOTESE",
      titulo: "As vendas da Saipos podem estar incompletas",
      detalhe:
        "A última sincronização é anterior ao fim do período. Venda que ainda não chegou diminui a receita e eleva o percentual.",
      impactoCentavos: null,
      acao: null,
    });
  }
  if (atual.receita.semDetalhe > 0) {
    achados.push({
      grau: "HIPOTESE",
      titulo: `${atual.receita.semDetalhe} ${atual.receita.semDetalhe === 1 ? "venda entrou" : "vendas entraram"} na receita pelo total`,
      detalhe:
        "Sem o detalhe de taxa de entrega e de serviço, o total foi usado. A receita de produtos pode estar um pouco acima da real, e o percentual um pouco abaixo.",
      impactoCentavos: null,
      acao: null,
    });
  }

  const explicadoCentavos = achados
    .filter((a) => a.grau === "FATO" && a.impactoCentavos !== null)
    .reduce((s, a) => s + a.impactoCentavos!, 0);

  return {
    comparavel,
    variacaoBps,
    variacaoCentavos,
    achados,
    explicadoCentavos,
    residualCentavos:
      variacaoCentavos === null ? null : variacaoCentavos - explicadoCentavos,
  };
}
