/**
 * O QUE TODA FERRAMENTA DEVOLVE — as regras comuns da §10 do desenho.
 *
 * Dinheiro sai em centavos e também escrito em reais; todo horário sai já no
 * horário de Brasília. O modelo não converte fuso nem faz conta: recebe
 * pronto. Tudo aqui é função pura.
 */

const FUSO = "America/Sao_Paulo";

const formatoReais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const formatoDia = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO });
const formatoHorario = new Intl.DateTimeFormat("sv-SE", {
  timeZone: FUSO,
  dateStyle: "short",
  timeStyle: "short",
});
const formatoDiaDaSemana = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  weekday: "long",
});

export type Dinheiro = { centavos: number; reais: string };

export function dinheiro(centavos: number): Dinheiro {
  return {
    centavos,
    // O Intl separa "R$" do número com espaço não separável; sai espaço comum.
    reais: formatoReais.format(centavos / 100).replace(/\u00a0/g, " "),
  };
}

/** "AAAA-MM-DD" no horário de Brasília. */
export function diaDeBrasilia(instante: Date): string {
  return formatoDia.format(instante);
}

/** "AAAA-MM-DD HH:MM" no horário de Brasília. */
export function horarioDeBrasilia(instante: Date | string): string {
  return formatoHorario.format(
    typeof instante === "string" ? new Date(instante) : instante,
  );
}

/** Soma dias a um "AAAA-MM-DD", sem depender do fuso da máquina. */
export function deslocarDia(dia: string, dias: number): string {
  return new Date(Date.parse(`${dia}T12:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** "quarta-feira", para um "AAAA-MM-DD". */
export function diaDaSemana(dia: string): string {
  return formatoDiaDaSemana.format(new Date(`${dia}T12:00:00Z`));
}

/** A segunda-feira da semana de um "AAAA-MM-DD". */
export function inicioDaSemana(dia: string): string {
  const desdeSegunda = (new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7;
  return deslocarDia(dia, -desdeSegunda);
}

export type Fonte = "Saipos" | "PDV do Tetteo";

/** O que TODA resposta traz: a unidade, a fonte e o horário da leitura. */
export function cabecalho(unidade: string, fonte: Fonte, agora: Date) {
  return {
    unidade,
    fonte,
    lidoEm: horarioDeBrasilia(agora),
    fuso: "horário de Brasília",
  };
}

/** O nome da unidade da consulta — ou a rede inteira, sem unidade. */
export function rotuloDaUnidade(sessao: {
  unidadeAtiva: { nome: string } | null;
  unidadesVisiveis: { nome: string }[];
}): string {
  if (sessao.unidadeAtiva) return sessao.unidadeAtiva.nome;
  const nomes = sessao.unidadesVisiveis.map((u) => u.nome);
  return `Rede inteira (${nomes.length} ${nomes.length === 1 ? "unidade" : "unidades"}: ${nomes.join(", ")})`;
}
