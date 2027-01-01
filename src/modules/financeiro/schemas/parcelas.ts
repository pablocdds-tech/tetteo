import { dataBancaria } from "./bancos";
import { dividirEmParcelas, vencimentosMensais } from "./dinheiro";

/**
 * PARCELAS — uma compra, N datas de pagamento.
 *
 * A despesa é uma só (a competência é a da compra); o que se divide é o caixa.
 * O valor é repartido em centavos por `dividirEmParcelas` — a soma das
 * parcelas é sempre o total, e os centavos que sobram ficam nas primeiras
 * (R$ 100 em 3× = 33,34 + 33,33 + 33,33). Os vencimentos caem no mesmo dia
 * dos meses seguintes por `vencimentosMensais` (dia 31 vira o último dia do
 * mês curto, sem empurrar as parcelas seguintes).
 */

export type ParcelaPlanejada = {
  numero: number;
  centavos: number;
  /** "AAAA-MM-DD" */
  vencimento: string;
};

export function planejarParcelas(
  totalCentavos: number,
  vezes: number,
  primeiroVencimento: string,
): ParcelaPlanejada[] {
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos <= 0)
    throw new Error("Informe um valor maior que zero.");
  if (!Number.isInteger(vezes) || vezes < 1 || vezes > 60)
    throw new Error("Parcele entre 1 e 60 vezes.");
  if (totalCentavos < vezes)
    throw new Error("O valor precisa dar pelo menos um centavo por parcela.");
  dataBancaria(primeiroVencimento);
  const valores = dividirEmParcelas(totalCentavos / 100, vezes).map((v) =>
    Math.round(v * 100),
  );
  // A data é de calendário: montada e lida com os mesmos campos locais, o
  // resultado não depende do fuso de quem executa.
  const [ano, mes, dia] = primeiroVencimento.split("-").map(Number);
  const datas = vencimentosMensais(new Date(ano, mes - 1, dia, 12), vezes);
  const dois = (n: number) => String(n).padStart(2, "0");
  const parcelas = valores.map((centavos, i) => ({
    numero: i + 1,
    centavos,
    vencimento: `${datas[i].getFullYear()}-${dois(datas[i].getMonth() + 1)}-${dois(datas[i].getDate())}`,
  }));
  if (parcelas.reduce((s, p) => s + p.centavos, 0) !== totalCentavos)
    throw new Error("A soma das parcelas não fechou com o total.");
  return parcelas;
}

export type ParcelaDoGrupo = {
  id: string;
  parcela: number | null;
  status: "ABERTO" | "QUITADO" | "CANCELADO";
  /** Dia do vencimento, "AAAA-MM-DD". */
  dia: string;
  liquidoCentavos: number;
  pagoCentavos: number;
};

export type ResumoDoGrupo = {
  totalCentavos: number;
  pagoCentavos: number;
  abertoCentavos: number;
  quantidade: number;
  quitadas: number;
  canceladas: number;
  /** A próxima parcela com saldo, pela data. */
  proxima: {
    id: string;
    parcela: number | null;
    dia: string;
    centavos: number;
  } | null;
};

/** O grupo inteiro: total, pago, em aberto e a próxima a vencer. */
export function resumirGrupo(parcelas: ParcelaDoGrupo[]): ResumoDoGrupo {
  const vivas = parcelas.filter((p) => p.status !== "CANCELADO");
  const abertas = vivas
    .filter((p) => p.status === "ABERTO" && p.liquidoCentavos > p.pagoCentavos)
    .sort(
      (a, b) =>
        a.dia.localeCompare(b.dia) || (a.parcela ?? 0) - (b.parcela ?? 0),
    );
  const total = vivas.reduce((s, p) => s + p.liquidoCentavos, 0);
  const pago = vivas.reduce((s, p) => s + p.pagoCentavos, 0);
  return {
    totalCentavos: total,
    pagoCentavos: pago,
    abertoCentavos: total - pago,
    quantidade: parcelas.length,
    quitadas: vivas.filter((p) => p.status === "QUITADO").length,
    canceladas: parcelas.length - vivas.length,
    proxima: abertas[0]
      ? {
          id: abertas[0].id,
          parcela: abertas[0].parcela,
          dia: abertas[0].dia,
          centavos: abertas[0].liquidoCentavos - abertas[0].pagoCentavos,
        }
      : null,
  };
}
