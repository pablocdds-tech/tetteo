import type { EstadoDaLoja } from "./horarios";
import { relogioLocal } from "./horarios";
import type { Loja } from "./types";

/**
 * O TEMPO DE ENTREGA DE AGORA, dito por uma pessoa.
 *
 * Quem está na loja escolhe como a entrega está; a página mostra na hora. O que
 * foi escolhido vale só naquele dia de trabalho: esquecido, volta para "Rápida".
 */
export const NIVEIS = ["longa", "rapida", "ultraRapida"] as const;
export type Nivel = (typeof NIVEIS)[number];
export type Faixa = { de: number; ate: number };
export type Entrega = {
  mostrar: boolean;
  faixas: Record<Nivel, Faixa>;
  /** A última escolha. Sem ela, ou se for de outro dia, vale "rapida". */
  agora?: { nivel: Nivel | "pausada"; em: string; por: string };
};
export const ROTULO_NIVEL: Record<Nivel | "pausada", string> = {
  ultraRapida: "Ultra rápida",
  rapida: "Rápida",
  longa: "Prazo mais longo",
  pausada: "Entrega pausada",
};
/** Só um ponto de partida para a equipe ajustar: começa sem aparecer. */
export const ENTREGA_INICIAL: Entrega = {
  mostrar: false,
  faixas: {
    ultraRapida: { de: 20, ate: 30 },
    rapida: { de: 35, ate: 50 },
    longa: { de: 60, ate: 80 },
  },
};

/** O expediente que passa da meia-noite ainda é o mesmo dia: a virada é às 5h. */
const diaDeTrabalho = (d: Date, fuso: string) =>
  relogioLocal(new Date(d.getTime() - 5 * 3_600_000), fuso).data;

export function escolhaDeHoje(e: Entrega, fuso: string, agora: Date) {
  const c = e.agora;
  return c && diaDeTrabalho(new Date(c.em), fuso) === diaDeTrabalho(agora, fuso)
    ? c
    : null;
}

/** O que o cliente recebe: nunca quem mudou. */
export type EntregaPublica = {
  nivel: Nivel | "pausada";
  faixas: Record<Nivel, Faixa>;
  /** Quando alguém da loja confirmou, hoje. */
  em: string | null;
  /** Fuso da loja, para escrever a hora como ela é lá. */
  fuso: string;
};
export function entregaPublica(
  e: Entrega | null,
  fuso: string,
  agora: Date,
): EntregaPublica | null {
  if (!e?.mostrar) return null;
  const c = escolhaDeHoje(e, fuso, agora);
  return {
    nivel: c?.nivel ?? "rapida",
    faixas: e.faixas,
    em: c?.em ?? null,
    fuso,
  };
}

/**
 * Só aparece enquanto se entrega. Quem tem horário de delivery, na semana ou na
 * data especial de hoje, segue o dele; quem não tem, segue o da loja.
 */
export const entregandoAgora = (
  lojas: Loja[],
  estados: Record<string, EstadoDaLoja>,
  agora: Date,
) =>
  lojas.some((l) => {
    const hoje = diaDeTrabalho(agora, l.fusoHorario);
    const especial = l.datasEspeciais?.find((d) => d.data === hoje);
    const temHorario =
      especial?.delivery?.length || l.horarios.some((h) => h.delivery?.length);
    return temHorario
      ? estados[l.id].servicosAbertos.includes("delivery")
      : estados[l.id].aberto;
  });

/** "25 a 35 min"; de uma hora em diante, "1h a 1h20". */
export function escreverFaixa({ de, ate }: Faixa): string {
  if (ate < 60) return `${de} a ${ate} min`;
  const h = (m: number) =>
    m < 60
      ? `${m} min`
      : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
  return `${h(de)} a ${h(ate)}`;
}

/** Nulo quando está tudo certo. A escala precisa ir do menor para o maior. */
export function validarFaixas(f: Record<Nivel, Faixa>): string | null {
  for (const n of NIVEIS) {
    const { de, ate } = f[n];
    if (![de, ate].every((v) => Number.isInteger(v) && v >= 5 && v <= 240))
      return `${ROTULO_NIVEL[n]}: use minutos inteiros, de 5 a 240.`;
    if (de >= ate)
      return `${ROTULO_NIVEL[n]}: o segundo tempo precisa ser maior que o primeiro.`;
  }
  if (!(f.ultraRapida.ate <= f.rapida.ate && f.rapida.ate <= f.longa.ate))
    return "Os tempos precisam aumentar: Ultra rápida, Rápida e Prazo mais longo.";
  return null;
}
