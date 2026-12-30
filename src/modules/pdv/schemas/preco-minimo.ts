import type { ProdutoPdv } from "../types";

/** O menor preço que o produto pode ter, já com as escolhas obrigatórias. */
export function precoMinimo(
  produto: Pick<ProdutoPdv, "precoCentavos" | "grupos">,
) {
  return (
    produto.precoCentavos +
    produto.grupos.reduce((soma, grupo) => {
      if (!grupo.minimo) return soma;
      const precos = grupo.opcoes
        .map((o) => o.precoCentavos)
        .sort((a, b) => a - b);
      const selecionados = precos.slice(0, grupo.minimo);
      const acrescimo = selecionados.reduce((total, preco) => total + preco, 0);
      return (
        soma +
        (grupo.calculo === "MEDIA"
          ? Math.round(acrescimo / selecionados.length)
          : acrescimo)
      );
    }, 0)
  );
}
