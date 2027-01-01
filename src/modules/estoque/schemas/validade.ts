/**
 * A VALIDADE — o que venceu, o que vence esta semana, o que vence depois.
 *
 * A data de vencimento é um DIA, sem hora: o que vence dia 12 vale até o fim
 * do dia 12. Por isso tudo aqui trabalha com o dia em texto ("2027-01-12") e
 * compara com o dia de HOJE NA LOJA — às 22h de Mossoró o servidor já está no
 * dia seguinte, e usar o dia dele faria o iogurte vencer três horas antes.
 *
 * Funções puras.
 */

/** Quantos dias antes do vencimento o lote entra em "vencendo". */
export const DIAS_DE_ALERTA = 7;

export type SituacaoDaValidade = "VENCIDO" | "VENCENDO" | "DEPOIS";

export const ROTULO_DA_VALIDADE: Record<SituacaoDaValidade, string> = {
  VENCIDO: "Vencido",
  VENCENDO: `Vence em até ${DIAS_DE_ALERTA} dias`,
  DEPOIS: "Vence depois",
};

const FORMATO_DO_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2027-01-12" → o número do dia (dias desde 1970), ou `null` se não é data. */
function numeroDoDia(dia: string): number | null {
  const partes = FORMATO_DO_DIA.exec(dia);
  if (!partes) return null;
  const [ano, mes, diaDoMes] = [
    Number(partes[1]),
    Number(partes[2]),
    Number(partes[3]),
  ];
  const instante = Date.UTC(ano, mes - 1, diaDoMes);
  const data = new Date(instante);
  // 31 de fevereiro "existe" para o Date: ele vira 3 de março. Não para nós.
  if (
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== diaDoMes
  ) {
    return null;
  }
  return Math.round(instante / 86_400_000);
}

/** O dia digitado num campo de data, conferido. `null` se não é um dia. */
export function lerDia(texto: string): string | null {
  const limpo = (texto ?? "").trim();
  return numeroDoDia(limpo) === null ? null : limpo;
}

/** O dia de uma coluna `DATE` (que o Prisma devolve como meia-noite UTC). */
export const diaDaData = (data: Date) => data.toISOString().slice(0, 10);

/** O dia para gravar numa coluna `DATE`. */
export const dataDoDia = (dia: string) => new Date(`${dia}T00:00:00.000Z`);

/** Que dia é hoje no relógio da loja. */
export function hojeNaLoja(agora: Date, fuso: string) {
  // "en-CA" escreve AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
}

/** Quantos dias faltam. Zero = vence hoje; negativo = já venceu. */
export function diasAteVencer(venceEm: string, hoje: string): number {
  const vence = numeroDoDia(venceEm);
  const agora = numeroDoDia(hoje);
  if (vence === null || agora === null) {
    throw new Error("Data de validade inválida.");
  }
  return vence - agora;
}

export type Validade = {
  situacao: SituacaoDaValidade;
  dias: number;
  /** "venceu há 3 dias", "vence hoje", "vence em 5 dias". */
  texto: string;
};

/**
 * Classifica um lote.
 *
 * O que vence HOJE ainda vale hoje: é "vencendo", não "vencido". Vencido é o
 * que a data já passou. O sétimo dia ainda é "vencendo"; o oitavo é "depois".
 */
export function classificarValidade(venceEm: string, hoje: string): Validade {
  const dias = diasAteVencer(venceEm, hoje);
  if (dias < 0) {
    return {
      situacao: "VENCIDO",
      dias,
      texto: dias === -1 ? "venceu ontem" : `venceu há ${-dias} dias`,
    };
  }
  const texto =
    dias === 0
      ? "vence hoje"
      : dias === 1
        ? "vence amanhã"
        : `vence em ${dias} dias`;
  return {
    situacao: dias <= DIAS_DE_ALERTA ? "VENCENDO" : "DEPOIS",
    dias,
    texto,
  };
}

/** "2027-01-12" → "12/01/2027". */
export function diaPorExtenso(dia: string) {
  const partes = FORMATO_DO_DIA.exec(dia);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : dia;
}
