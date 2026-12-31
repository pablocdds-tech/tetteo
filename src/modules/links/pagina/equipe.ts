/** O que a equipe pode fazer com reservas, bloqueios e candidaturas. */
import { dataValida, type StatusDaReserva } from "./reservas";

/**
 * Mudanças de situação que a loja pode fazer. Cancelada não volta: a mesa pode
 * já ter sido dada a outra pessoa. Compareceu e não compareceu podem ser
 * corrigidos um pelo outro, para consertar um toque errado.
 */
const TRANSICOES: Record<StatusDaReserva, StatusDaReserva[]> = {
  solicitada: ["confirmada", "cancelada"],
  confirmada: ["compareceu", "nao_compareceu", "cancelada"],
  compareceu: ["nao_compareceu"],
  nao_compareceu: ["compareceu"],
  cancelada: [],
};
export const transicoes = (de: StatusDaReserva): StatusDaReserva[] =>
  TRANSICOES[de] ?? [];
export const podeMudar = (de: StatusDaReserva, para: StatusDaReserva) =>
  transicoes(de).includes(para);

export const ROTULO_ACAO: Record<StatusDaReserva, string> = {
  solicitada: "Reabrir",
  confirmada: "Confirmar",
  cancelada: "Cancelar",
  compareceu: "Compareceu",
  nao_compareceu: "Não veio",
};

export const STATUS_CANDIDATURA = [
  "nova",
  "em_analise",
  "entrevista",
  "aprovada",
  "recusada",
] as const;
export type StatusDaCandidatura = (typeof STATUS_CANDIDATURA)[number];
export const ROTULO_CANDIDATURA: Record<StatusDaCandidatura, string> = {
  nova: "Nova",
  em_analise: "Em análise",
  entrevista: "Entrevista",
  aprovada: "Aprovada",
  recusada: "Recusada",
};

export type Bloqueio = {
  id: string;
  lojaId: string;
  data: string;
  inicio?: string;
  fim?: string;
  motivo?: string;
  criadoPor: string;
  criadoEm: string;
};

/** Confere um bloqueio pedido pela loja. Sem horário = dia inteiro. */
export function validarBloqueio(
  b: {
    lojaId: string;
    data: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
  },
  lojasComReserva: string[],
): string | null {
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!lojasComReserva.includes(b.lojaId)) return "Escolha a unidade.";
  if (!dataValida(b.data)) return "Escolha a data.";
  if (!!b.inicio !== !!b.fim)
    return "Informe o início e o fim, ou deixe os dois vazios para bloquear o dia inteiro.";
  if (b.inicio && (!hora.test(b.inicio) || !hora.test(b.fim!)))
    return "Horário inválido.";
  if (b.inicio && b.inicio === b.fim)
    return "O início e o fim não podem ser iguais.";
  if ((b.motivo ?? "").length > 120) return "O motivo ficou longo demais.";
  return null;
}
