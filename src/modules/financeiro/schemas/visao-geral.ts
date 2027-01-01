import { dataBancaria, diaNoFuso, inicioNoFuso } from "./bancos";

/**
 * A VISÃO GERAL DO FINANCEIRO — a conta, sem banco.
 *
 * Tudo aqui é centavo inteiro e dia "AAAA-MM-DD". Nenhuma função lê o relógio:
 * o "hoje" chega por parâmetro, já no fuso da unidade.
 *
 * ---------------------------------------------------------------------------
 * O DIA DO VENCIMENTO, e por que ele tem uma função só.
 *
 * `vencimento` é um instante (DateTime), mas a pergunta é de calendário: "vence
 * em que dia?". O banco guarda esse dia de dois jeitos, e os dois estão vivos:
 *
 *   - o formulário do Financeiro grava a DATA, como meia-noite UTC
 *     ("2027-01-05T00:00:00Z" quer dizer dia 5, em qualquer fuso);
 *   - fluxos antigos (nota importada, painel) gravam um INSTANTE local
 *     ("2027-01-05T03:00:00Z" é a meia-noite do dia 5 em Fortaleza).
 *
 * Ler o primeiro no fuso da loja devolve o dia 4; ler o segundo em UTC pode
 * devolver o dia seguinte. Era esse o "um dia de diferença" entre o Painel e o
 * Financeiro. A regra: meia-noite UTC exata é uma data sem hora e vale como
 * está escrita; qualquer outro instante é lido no fuso da unidade.
 * ---------------------------------------------------------------------------
 */
export function diaDoVencimento(vencimento: Date, fuso: string): string {
  const iso = vencimento.toISOString();
  return iso.endsWith("T00:00:00.000Z")
    ? iso.slice(0, 10)
    : diaNoFuso(vencimento, fuso);
}

/** Soma dias de calendário a um dia "AAAA-MM-DD" (sem fuso, sem horário). */
export function somarDias(dia: string, dias: number): string {
  const [ano, mes, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, d + dias)).toISOString().slice(0, 10);
}

/** Dias de calendário de `de` até `ate` (negativo quando `ate` vem antes). */
export function diasEntre(de: string, ate: string): number {
  const ms = (dia: string) => {
    const [ano, mes, d] = dia.split("-").map(Number);
    return Date.UTC(ano, mes - 1, d);
  };
  return Math.round((ms(ate) - ms(de)) / 86400000);
}

export type Recorte = "vencidos" | "hoje" | "7dias" | "30dias";

/**
 * O intervalo de dias de cada recorte. "7 dias" e "30 dias" começam AMANHÃ:
 * hoje e vencido têm número próprio, e somar o mesmo boleto em duas caixas é
 * o jeito mais rápido de uma tela de caixa perder a confiança.
 */
export function diasDoRecorte(
  recorte: Recorte,
  hoje: string,
): { de: string | null; ate: string } {
  if (recorte === "vencidos") return { de: null, ate: somarDias(hoje, -1) };
  if (recorte === "hoje") return { de: hoje, ate: hoje };
  return {
    de: somarDias(hoje, 1),
    ate: somarDias(hoje, recorte === "7dias" ? 7 : 30),
  };
}

export type FiltroDeVencimento = {
  /** Instantes lidos no fuso: `gte <= vencimento < lt`. */
  gte: Date | null;
  lt: Date | null;
  /** Meias-noites UTC que caem na faixa acima mas são de um dia de fora. */
  excluir: Date[];
  /** Meias-noites UTC de um dia de dentro que a faixa acima deixou de fora. */
  incluir: Date[];
};

/**
 * A mesma regra de `diaDoVencimento`, escrita como filtro de banco — para que
 * o total da visão geral e a lista que o link abre sejam a MESMA conta.
 *
 * A faixa por instante cobre os vencimentos com hora; as meias-noites UTC
 * (datas sem hora) são corrigidas uma a uma nas duas bordas. Só as bordas
 * divergem: nenhum fuso se afasta de UTC um dia inteiro.
 */
export function filtroDeVencimento(
  de: string | null,
  ate: string | null,
  fuso: string,
): FiltroDeVencimento {
  const gte = de ? inicioNoFuso(de, fuso) : null;
  const lt = ate ? inicioNoFuso(somarDias(ate, 1), fuso) : null;
  const excluir: Date[] = [];
  const incluir: Date[] = [];
  const bordas = new Set<string>();
  if (de) [somarDias(de, -1), de].forEach((d) => bordas.add(d));
  if (ate) [ate, somarDias(ate, 1)].forEach((d) => bordas.add(d));
  for (const dia of bordas) {
    const meiaNoite = dataBancaria(dia);
    const deveria = (!de || dia >= de) && (!ate || dia <= ate);
    const caiu = (!gte || meiaNoite >= gte) && (!lt || meiaNoite < lt);
    if (deveria && !caiu) incluir.push(meiaNoite);
    if (!deveria && caiu) excluir.push(meiaNoite);
  }
  return { gte, lt, excluir, incluir };
}

export type TituloAberto = {
  direcao: "PAGAR" | "RECEBER";
  /** Dia do vencimento, já resolvido por `diaDoVencimento`. */
  dia: string;
  /** O que falta: líquido menos baixas. Sempre positivo. */
  centavos: number;
};

export type Total = { centavos: number; quantidade: number };

export type FaixasDeVencimento = {
  vencido: Total;
  hoje: Total;
  /** De amanhã até hoje + 7. */
  seteDias: Total;
  /** De amanhã até hoje + 30 (contém os sete dias). */
  trintaDias: Total;
  /** Tudo o que está em aberto, em qualquer data. */
  emAberto: Total;
};

export type DiaProjetado = {
  dia: string;
  entradas: number;
  saidas: number;
  /** `null` quando o saldo de partida não é conhecido. */
  saldo: number | null;
};

export type SemanaProjetada = {
  de: string;
  ate: string;
  entradas: number;
  saidas: number;
  saldoFinal: number | null;
  menorSaldo: number | null;
  /** O primeiro dia negativo do período cai nesta semana. */
  critica: boolean;
};

export type VisaoGeral = {
  hoje: string;
  pagar: FaixasDeVencimento;
  receber: FaixasDeVencimento;
  projecao: {
    dias: DiaProjetado[];
    semanas: SemanaProjetada[];
    primeiroNegativo: { dia: string; saldo: number } | null;
    menorSaldo: { dia: string; saldo: number } | null;
    /** A pagar vencido, somado às saídas do primeiro dia. */
    vencidoConsiderado: number;
    /** A receber vencido, que NÃO entra na projeção. */
    atrasadoIgnorado: number;
  };
};

const zero = (): Total => ({ centavos: 0, quantidade: 0 });
const faixas = (): FaixasDeVencimento => ({
  vencido: zero(),
  hoje: zero(),
  seteDias: zero(),
  trintaDias: zero(),
  emAberto: zero(),
});
function somar(total: Total, centavos: number) {
  total.centavos += centavos;
  total.quantidade += 1;
}

/** Quantos dias, além de hoje, a projeção alcança. */
export const HORIZONTE_DA_PROJECAO = 30;

/**
 * @param saldoCentavos a soma dos saldos das contas; `null` quando quem olha
 *   não pode ver saldo — a projeção devolve só o movimento, sem saldo.
 *
 * DUAS HIPÓTESES, as duas conservadoras e escritas na tela:
 *   - o A PAGAR VENCIDO sai no primeiro dia (a dívida já existe);
 *   - o A RECEBER VENCIDO não entra (não se conta com dinheiro atrasado).
 */
export function montarVisaoGeral({
  hoje,
  saldoCentavos,
  titulos,
}: {
  hoje: string;
  saldoCentavos: number | null;
  titulos: TituloAberto[];
}): VisaoGeral {
  const pagar = faixas();
  const receber = faixas();
  const fim7 = somarDias(hoje, 7);
  const fim30 = somarDias(hoje, HORIZONTE_DA_PROJECAO);
  const entradas = new Map<string, number>();
  const saidas = new Map<string, number>();

  for (const t of titulos) {
    if (!Number.isSafeInteger(t.centavos) || t.centavos <= 0) continue;
    const lado = t.direcao === "PAGAR" ? pagar : receber;
    const mapa = t.direcao === "PAGAR" ? saidas : entradas;
    somar(lado.emAberto, t.centavos);
    if (t.dia < hoje) {
      somar(lado.vencido, t.centavos);
      if (t.direcao === "PAGAR")
        mapa.set(hoje, (mapa.get(hoje) ?? 0) + t.centavos);
      continue;
    }
    if (t.dia === hoje) somar(lado.hoje, t.centavos);
    else {
      if (t.dia <= fim7) somar(lado.seteDias, t.centavos);
      if (t.dia <= fim30) somar(lado.trintaDias, t.centavos);
    }
    if (t.dia <= fim30) mapa.set(t.dia, (mapa.get(t.dia) ?? 0) + t.centavos);
  }

  const dias: DiaProjetado[] = [];
  let saldo = saldoCentavos;
  let primeiroNegativo: VisaoGeral["projecao"]["primeiroNegativo"] = null;
  let menorSaldo: VisaoGeral["projecao"]["menorSaldo"] = null;
  for (let i = 0; i <= HORIZONTE_DA_PROJECAO; i++) {
    const dia = somarDias(hoje, i);
    const entra = entradas.get(dia) ?? 0;
    const sai = saidas.get(dia) ?? 0;
    if (saldo !== null) {
      saldo += entra - sai;
      if (saldo < 0 && !primeiroNegativo) primeiroNegativo = { dia, saldo };
      if (!menorSaldo || saldo < menorSaldo.saldo) menorSaldo = { dia, saldo };
    }
    dias.push({ dia, entradas: entra, saidas: sai, saldo });
  }

  const semanas: SemanaProjetada[] = [];
  for (let i = 0; i < dias.length; i += 7) {
    const bloco = dias.slice(i, i + 7);
    const saldos = bloco
      .map((d) => d.saldo)
      .filter((s): s is number => s !== null);
    semanas.push({
      de: bloco[0].dia,
      ate: bloco[bloco.length - 1].dia,
      entradas: bloco.reduce((s, d) => s + d.entradas, 0),
      saidas: bloco.reduce((s, d) => s + d.saidas, 0),
      saldoFinal: bloco[bloco.length - 1].saldo,
      menorSaldo: saldos.length ? Math.min(...saldos) : null,
      critica:
        !!primeiroNegativo && bloco.some((d) => d.dia === primeiroNegativo.dia),
    });
  }

  return {
    hoje,
    pagar,
    receber,
    projecao: {
      dias,
      semanas,
      primeiroNegativo,
      menorSaldo,
      vencidoConsiderado: pagar.vencido.centavos,
      atrasadoIgnorado: receber.vencido.centavos,
    },
  };
}

/** "Vencido há 3 dias", "Vence hoje", "Vence em 5 dias" — estado em texto. */
export function situacaoDoVencimento(
  dia: string,
  hoje: string,
): { tom: "ruim" | "aviso" | "neutro"; texto: string; dias: number } {
  const dias = diasEntre(hoje, dia);
  if (dias < 0)
    return {
      tom: "ruim",
      texto: dias === -1 ? "Vencido há 1 dia" : `Vencido há ${-dias} dias`,
      dias,
    };
  if (dias === 0) return { tom: "aviso", texto: "Vence hoje", dias };
  return {
    tom: "neutro",
    texto: dias === 1 ? "Vence amanhã" : `Vence em ${dias} dias`,
    dias,
  };
}
