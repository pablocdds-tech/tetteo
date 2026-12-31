import { minutos } from "./horarios";
import { alocarMesas, mesasLivres, type Reserva } from "./reservas";
import type { Loja, Mesa } from "./types";

/** Reserva feita em outro canal (o atendimento por WhatsApp): só hora e pessoas. */
export type ReservaDeOutroCanal = { hora: string; pessoas: number };

/**
 * As mesas de um grupo que já foi confirmado em outro canal. Se nenhuma junção
 * prevista o comporta, ele vem do mesmo jeito: ocupa as maiores mesas livres até
 * caber, em vez de sumir da conta e deixar a mesa ser vendida de novo.
 */
function mesasPara(livres: Mesa[], pessoas: number): string[] {
  const previstas = alocarMesas(livres, pessoas);
  if (previstas) return previstas;
  const usadas: string[] = [];
  let lugares = 0;
  for (const m of [...livres].sort((a, b) => b.lugares - a.lugares)) {
    if (lugares >= pessoas) break;
    usadas.push(m.id);
    lugares += m.lugares;
  }
  return usadas;
}

/**
 * Junta às reservas da página as que o atendimento já confirmou, para as duas
 * portas não venderem a mesma mesa. Lá a reserva não tem mesa marcada: aqui
 * ela ocupa a que seria dada a um grupo daquele tamanho.
 */
export function comOutrosCanais(
  loja: Loja,
  reservas: Reserva[],
  outras: ReservaDeOutroCanal[],
  data: string,
): Reserva[] {
  const regras = loja.reservas;
  if (!regras?.ativa) return reservas;
  const juntas = [...reservas];
  for (const o of [...outras].sort((a, b) => a.hora.localeCompare(b.hora))) {
    const inicioMin = minutos(o.hora);
    if (inicioMin == null) continue;
    const daLoja = juntas.filter((r) => r.lojaId === loja.id);
    juntas.push({
      id: `outro-canal-${juntas.length}`,
      codigo: "",
      lojaId: loja.id,
      data,
      hora: o.hora,
      inicioMin,
      fimMin: inicioMin + regras.duracaoMin,
      pessoas: o.pessoas,
      mesas: mesasPara(mesasLivres(regras, daLoja, data, inicioMin), o.pessoas),
      nome: "",
      telefone: "",
      status: "confirmada",
      criadoEm: "",
      historico: [],
    });
  }
  return juntas;
}
