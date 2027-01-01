import { emCentavos, emMilesimos, percentualDe } from "@/lib/exato";
import { formatarMoeda, formatarQuantidade, lerNumeroBr } from "@/lib/numero";

import type { Tolerancia } from "./conferencia";

/**
 * A TOLERÂNCIA COMO SE DIGITA E COMO SE LÊ.
 *
 * Três campos, todos opcionais: quantidade, percentual e reais. Vazio é
 * "este limite não existe" — nunca zero. Zero é um limite de verdade:
 * "nenhuma diferença passa".
 *
 * Quando mais de um está preenchido, a diferença precisa caber em TODOS:
 * passar em um e estourar em outro é estourar (`avaliarTolerancia`).
 */

export type ToleranciaDigitada = {
  /** Na unidade do insumo: "0,5". */
  quantidade: string;
  /** "5" = 5%. */
  percentual: string;
  /** Em reais: "20". */
  valor: string;
};

type Leitura =
  { ok: true; tolerancia: Required<Tolerancia> } | { ok: false; erro: string };

function ler(texto: string, rotulo: string, maximo: number) {
  const numero = lerNumeroBr(texto ?? "");
  if (numero === null) return { ok: true as const, valor: null };
  if (numero === undefined) {
    return {
      ok: false as const,
      erro: `Não deu para entender ${rotulo}. Use vírgula para os decimais.`,
    };
  }
  if (numero < 0) {
    return { ok: false as const, erro: `${rotulo} não pode ser negativa.` };
  }
  if (numero > maximo) {
    return { ok: false as const, erro: `${rotulo} está alta demais.` };
  }
  return { ok: true as const, valor: numero };
}

export function lerTolerancia(digitada: ToleranciaDigitada): Leitura {
  const quantidade = ler(
    digitada.quantidade,
    "A tolerância em quantidade",
    1_000_000,
  );
  if (!quantidade.ok) return quantidade;
  const percentual = ler(digitada.percentual, "A tolerância em %", 100);
  if (!percentual.ok) return percentual;
  const valor = ler(digitada.valor, "A tolerância em R$", 1_000_000);
  if (!valor.ok) return valor;

  return {
    ok: true,
    tolerancia: {
      milesimos:
        quantidade.valor === null ? null : emMilesimos(quantidade.valor),
      // 5% → 500 pontos-base; R$ 20 → 2000 centavos. Inteiros, como o resto.
      bps: percentual.valor === null ? null : emCentavos(percentual.valor),
      centavos: valor.valor === null ? null : emCentavos(valor.valor),
    },
  };
}

/** "até 0,5 kg · até 5% · até R$ 20,00". Vazio quando não há regra. */
export function descreverTolerancia(
  tolerancia: Tolerancia | null | undefined,
  unidade: string | null,
) {
  if (!tolerancia) return "";
  const partes: string[] = [];
  if (tolerancia.milesimos != null) {
    partes.push(
      `até ${formatarQuantidade(tolerancia.milesimos / 1000)}${unidade ? ` ${unidade}` : " (na unidade de cada insumo)"}`,
    );
  }
  if (tolerancia.bps !== null) {
    partes.push(
      `até ${percentualDe(tolerancia.bps, tolerancia.bps % 100 === 0 ? 0 : 1)}%`,
    );
  }
  if (tolerancia.centavos !== null) {
    partes.push(`até ${formatarMoeda(tolerancia.centavos / 100)}`);
  }
  return partes.join(" · ");
}

/** A tolerância de volta aos campos do formulário. */
export function toleranciaParaCampos(
  tolerancia: Tolerancia | null | undefined,
): ToleranciaDigitada {
  const campo = (n: number | null | undefined, divisor: number) =>
    n == null ? "" : String(n / divisor).replace(".", ",");
  return {
    quantidade: campo(tolerancia?.milesimos, 1000),
    percentual: campo(tolerancia?.bps, 100),
    valor: campo(tolerancia?.centavos, 100),
  };
}
