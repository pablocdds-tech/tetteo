import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import {
  gerarCodigo,
  podeCancelar,
  prepararReserva,
  soDigitos,
  type DadosDaReserva,
  type Reserva,
} from "@/domain/reservas";
import type { Bloqueio } from "@/domain/painel";
import type { ConfiguracaoDoSite } from "@/domain/types";
import { comTrava, gravarLista, lerLista } from "./armazenamento";

export const lerReservas = () => lerLista<Reserva>("reservas");

/** Junta à configuração os bloqueios criados pela loja no painel. */
export async function comBloqueios(
  cfg: ConfiguracaoDoSite,
): Promise<ConfiguracaoDoSite> {
  const bloqueios = await lerLista<Bloqueio>("bloqueios");
  if (!bloqueios.length) return cfg;
  return {
    ...cfg,
    lojas: cfg.lojas.map((l) =>
      l.reservas
        ? {
            ...l,
            reservas: {
              ...l.reservas,
              bloqueios: [
                ...(l.reservas.bloqueios ?? []),
                ...bloqueios.filter((b) => b.lojaId === l.id),
              ],
            },
          }
        : l,
    ),
  };
}

/** Cria a reserva. A conferência de vaga e a gravação acontecem sob a mesma trava: a última mesa não é dada duas vezes. */
export function criarReserva(
  cfg: ConfiguracaoDoSite,
  d: DadosDaReserva,
  agora: Date,
) {
  return comTrava("reservas", async () => {
    const todas = await lerReservas();
    const loja = cfg.lojas.find((l) => l.id === d.lojaId);
    const p = prepararReserva(loja, todas, d, agora, cfg.diasFechados);
    if (!p.ok) return p;
    let codigo = gerarCodigo(randomInt);
    while (todas.some((r) => r.codigo === codigo))
      codigo = gerarCodigo(randomInt);
    const quando = agora.toISOString();
    const reserva: Reserva = {
      id: randomUUID(),
      codigo,
      lojaId: d.lojaId,
      data: d.data,
      hora: d.hora,
      inicioMin: p.inicioMin,
      fimMin: p.fimMin,
      pessoas: d.pessoas,
      mesas: p.mesas,
      ambiente: d.ambiente || undefined,
      nome: d.nome.trim(),
      telefone: p.telefone,
      motivo: d.motivo?.slice(0, 60) || undefined,
      observacoes: d.observacoes?.trim() || undefined,
      status: "solicitada",
      criadoEm: quando,
      historico: [{ quando, evento: "solicitada pelo site" }],
    };
    await gravarLista("reservas", [...todas, reserva]);
    return { ok: true as const, reserva };
  });
}

/** Acompanhar exige o código e os 4 últimos dígitos do WhatsApp: só o código não basta. */
function achar(
  todas: Reserva[],
  codigo: unknown,
  finalTelefone: unknown,
): Reserva | undefined {
  const c = String(codigo ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const f = soDigitos(String(finalTelefone ?? ""));
  if (c.length !== 8 || f.length !== 4) return undefined;
  return todas.find((r) => r.codigo === c && r.telefone.endsWith(f));
}

export async function consultarReserva(
  codigo: unknown,
  finalTelefone: unknown,
) {
  return achar(await lerReservas(), codigo, finalTelefone);
}

export function cancelarReserva(
  cfg: ConfiguracaoDoSite,
  codigo: unknown,
  finalTelefone: unknown,
  agora: Date,
) {
  return comTrava("reservas", async () => {
    const todas = await lerReservas();
    const r = achar(todas, codigo, finalTelefone);
    if (!r)
      return {
        ok: false as const,
        status: 404,
        mensagem:
          "Não encontramos essa reserva. Confira o código e os 4 últimos números do WhatsApp.",
      };
    const loja = cfg.lojas.find((l) => l.id === r.lojaId);
    if (!loja || !podeCancelar(r, loja, agora))
      return {
        ok: false as const,
        status: 409,
        mensagem:
          "Esta reserva não pode mais ser cancelada por aqui. Fale com a loja.",
      };
    r.status = "cancelada";
    r.historico.push({
      quando: agora.toISOString(),
      evento: "cancelada pelo cliente",
    });
    await gravarLista("reservas", todas);
    return { ok: true as const, reserva: r };
  });
}
