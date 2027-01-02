/**
 * O NÍVEL DE UM INSUMO — falta, sobra ou está certo.
 *
 * Função pura, em milésimos da unidade-base. A régua tem três marcas:
 *
 *     0 ──── ¼ do mínimo ──── mínimo ──────────── máximo ────
 *       CRÍTICO          BAIXO         ADEQUADO          EXCESSO
 *
 * Duas ausências têm nome próprio, porque nenhuma delas é "está tudo bem":
 * SEM_SALDO (ninguém contou) e SEM_REGRA (ninguém disse quanto é pouco).
 */

export type Nivel =
  "CRITICO" | "BAIXO" | "EXCESSO" | "ADEQUADO" | "SEM_REGRA" | "SEM_SALDO";

/** Abaixo desta fração do mínimo, o que falta vira urgência. */
const FRACAO_CRITICA = 4;

export type Medida = {
  /** `null` = o insumo nunca teve posição nesta loja. */
  saldoMilesimos: number | null;
  minimoMilesimos: number | null;
  maximoMilesimos: number | null;
};

export function classificarNivel({
  saldoMilesimos: saldo,
  minimoMilesimos: minimo,
  maximoMilesimos: maximo,
}: Medida): Nivel {
  if (saldo === null) return "SEM_SALDO";
  // A falta vem antes da sobra: o mínimo mora no cadastro do insumo e pode
  // subir depois, passando do máximo. Na dúvida, avisa que vai acabar.
  if (minimo !== null && saldo < minimo) {
    return saldo <= 0 || saldo * FRACAO_CRITICA < minimo ? "CRITICO" : "BAIXO";
  }
  if (maximo !== null && saldo > maximo) return "EXCESSO";
  // Só com o máximo não dá para dizer que o resto está adequado: pode ter
  // acabado, e ninguém cadastrou quanto é pouco.
  return minimo === null ? "SEM_REGRA" : "ADEQUADO";
}

/**
 * Quanto falta para o mínimo. Saldo negativo é erro de registro, não uma
 * dívida a comprar: conta como zero.
 */
export function faltaParaOMinimo({ saldoMilesimos, minimoMilesimos }: Medida) {
  if (saldoMilesimos === null || minimoMilesimos === null) return 0;
  return Math.max(0, minimoMilesimos - Math.max(0, saldoMilesimos));
}

/** Quanto passa do máximo. */
export function sobraDoMaximo({ saldoMilesimos, maximoMilesimos }: Medida) {
  if (saldoMilesimos === null || maximoMilesimos === null) return 0;
  return Math.max(0, saldoMilesimos - maximoMilesimos);
}
