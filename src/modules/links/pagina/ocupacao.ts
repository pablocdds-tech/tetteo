import { minutos } from "./horarios";
import { alocarMesas, mesasLivres, type Reserva } from "./reservas";
import type { Loja } from "./types";

/** Reserva feita em outro canal (o atendimento por WhatsApp): só hora e pessoas. */
export type ReservaDeOutroCanal = { hora: string; pessoas: number };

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
      mesas:
        alocarMesas(mesasLivres(regras, daLoja, data, inicioMin), o.pessoas) ??
        [],
      nome: "",
      telefone: "",
      status: "confirmada",
      criadoEm: "",
      historico: [],
    });
  }
  return juntas;
}
