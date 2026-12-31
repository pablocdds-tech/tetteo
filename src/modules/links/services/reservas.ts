import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import {
  liveReservationsOfDay,
  unitCapacityLock,
} from "@/server/atendimento-reservas";
import { db } from "@/server/db";
import { podeMudar, validarBloqueio } from "../pagina/equipe";
import { comOutrosCanais } from "../pagina/ocupacao";
import {
  dataValida,
  disponibilidade,
  gerarCodigo,
  podeCancelar,
  prepararReserva,
  soDigitos,
  type DadosDaReserva,
  type Reserva,
  type StatusDaReserva,
} from "../pagina/reservas";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";

/**
 * AS RESERVAS DA PÁGINA.
 *
 * O salão é um só. A conta de mesas livres junta as reservas da página com as
 * que o atendimento por WhatsApp já confirmou, e o atendimento conta as daqui
 * (`src/server/atendimento-reservas.ts`).
 */
type Transacao = Prisma.TransactionClient;
type Linha = Prisma.LinksReservaGetPayload<object>;
type Pagina = EscopoLinks & { cfg: ConfiguracaoDoSite };

export const paraReserva = (r: Linha): Reserva => ({
  id: r.id,
  codigo: r.codigo,
  lojaId: r.lojaId,
  data: r.data,
  hora: r.hora,
  inicioMin: r.inicioMin,
  fimMin: r.fimMin,
  pessoas: r.pessoas,
  mesas: r.mesas,
  ambiente: r.ambiente ?? undefined,
  nome: r.nome,
  telefone: r.telefone,
  motivo: r.motivo ?? undefined,
  observacoes: r.observacoes ?? undefined,
  status: r.status as StatusDaReserva,
  criadoEm: r.criadoEm.toISOString(),
  historico: r.historico as Reserva["historico"],
});
const soEscopo = ({ organizacaoId, unidadeId }: EscopoLinks) => ({
  organizacaoId,
  unidadeId,
});

/** Tudo o que ocupa o salão num dia, com os bloqueios já dentro das regras. */
async function diaDaPagina(tx: Transacao, pagina: Pagina, data: string) {
  const escopo = soEscopo(pagina);
  const [linhas, bloqueios, outras] = await Promise.all([
    tx.linksReserva.findMany({ where: { ...escopo, data } }),
    tx.linksBloqueio.findMany({ where: { ...escopo, data } }),
    liveReservationsOfDay(tx, escopo, data),
  ]);
  const cfg: ConfiguracaoDoSite = {
    ...pagina.cfg,
    lojas: pagina.cfg.lojas.map((l) =>
      l.reservas
        ? {
            ...l,
            reservas: {
              ...l.reservas,
              bloqueios: [
                ...(l.reservas.bloqueios ?? []),
                ...bloqueios
                  .filter((b) => b.lojaId === l.id)
                  .map((b) => ({
                    data: b.data,
                    inicio: b.inicio ?? undefined,
                    fim: b.fim ?? undefined,
                  })),
              ],
            },
          }
        : l,
    ),
  };
  // O atendimento reserva para a unidade: conta na primeira loja com reservas.
  const principal = cfg.lojas.find((l) => l.reservas?.ativa);
  const proprias = linhas.map(paraReserva);
  return {
    cfg,
    reservas: principal
      ? comOutrosCanais(principal, proprias, outras, data)
      : proprias,
  };
}

export async function horariosLivres(
  pagina: Pagina,
  p: { lojaId: string; data: string; pessoas: number; ambiente?: string },
  agora = new Date(),
) {
  if (
    !dataValida(p.data) ||
    !Number.isInteger(p.pessoas) ||
    p.pessoas < 1 ||
    p.pessoas > 500
  )
    return null;
  const { cfg, reservas } = await diaDaPagina(db, pagina, p.data);
  const loja = cfg.lojas.find((l) => l.id === p.lojaId);
  if (!loja?.reservas?.ativa) return null;
  // Só diz se há vaga: nem quem reservou, nem quantas mesas restam.
  return disponibilidade(loja, reservas, p, agora, cfg.diasFechados).map(
    ({ hora, disponivel, motivo }) => ({ hora, disponivel, motivo }),
  );
}

export class ReservaRecusada extends ErroLinks {
  constructor(
    readonly campo: string,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "ReservaRecusada";
  }
}

/** Uma reserva por vez na unidade: a última mesa não é dada duas vezes. */
const travarUnidade = (tx: Transacao, e: EscopoLinks) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links-reservas:${e.organizacaoId}:${e.unidadeId}`},0))`;

export async function criarReserva(
  pagina: Pagina,
  d: DadosDaReserva,
  agora = new Date(),
): Promise<Reserva> {
  return db.$transaction(async (tx) => {
    await travarUnidade(tx, pagina);
    // Só depois de conferir o formato: data e hora entram na chave da trava.
    if (dataValida(d.data) && /^\d{2}:\d{2}$/.test(d.hora))
      await unitCapacityLock(tx, pagina, d.data, d.hora);
    const { cfg, reservas } = dataValida(d.data)
      ? await diaDaPagina(tx, pagina, d.data)
      : { cfg: pagina.cfg, reservas: [] };
    const loja = cfg.lojas.find((l) => l.id === d.lojaId);
    const p = prepararReserva(loja, reservas, d, agora, cfg.diasFechados);
    if (!p.ok) throw new ReservaRecusada(p.campo, p.mensagem);
    let codigo = gerarCodigo(randomInt);
    while (await tx.linksReserva.count({ where: { codigo } }))
      codigo = gerarCodigo(randomInt);
    return paraReserva(
      await tx.linksReserva.create({
        data: {
          ...soEscopo(pagina),
          codigo,
          lojaId: d.lojaId,
          data: d.data,
          hora: d.hora,
          inicioMin: p.inicioMin,
          fimMin: p.fimMin,
          pessoas: d.pessoas,
          mesas: p.mesas,
          ambiente: d.ambiente || null,
          nome: d.nome.trim(),
          telefone: p.telefone,
          motivo: d.motivo?.slice(0, 60) || null,
          observacoes: d.observacoes?.trim() || null,
          criadoEm: agora,
          historico: [
            { quando: agora.toISOString(), evento: "recebida pela página" },
          ],
        },
      }),
    );
  });
}

/** Acompanhar exige o código e os 4 últimos números do WhatsApp. */
async function achar(
  tx: Transacao,
  escopo: EscopoLinks,
  codigo: unknown,
  finalTelefone: unknown,
) {
  const c = String(codigo ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const f = soDigitos(String(finalTelefone ?? ""));
  if (c.length !== 8 || f.length !== 4) return null;
  return tx.linksReserva.findFirst({
    where: { ...soEscopo(escopo), codigo: c, telefone: { endsWith: f } },
  });
}
const NAO_ACHOU =
  "Não encontramos essa reserva. Confira o código e os 4 últimos números do WhatsApp.";

export async function consultarReserva(
  pagina: Pagina,
  codigo: unknown,
  finalTelefone: unknown,
  agora = new Date(),
) {
  const r = await achar(db, pagina, codigo, finalTelefone);
  if (!r) throw new ReservaRecusada("codigo", NAO_ACHOU);
  const reserva = paraReserva(r);
  const loja = pagina.cfg.lojas.find((l) => l.id === r.lojaId);
  return {
    reserva,
    podeCancelar: !!loja && podeCancelar(reserva, loja, agora),
  };
}

export async function cancelarPeloCliente(
  pagina: Pagina,
  codigo: unknown,
  finalTelefone: unknown,
  agora = new Date(),
): Promise<Reserva> {
  return db.$transaction(async (tx) => {
    await travarUnidade(tx, pagina);
    const r = await achar(tx, pagina, codigo, finalTelefone);
    if (!r) throw new ReservaRecusada("codigo", NAO_ACHOU);
    const loja = pagina.cfg.lojas.find((l) => l.id === r.lojaId);
    if (!loja || !podeCancelar(paraReserva(r), loja, agora))
      throw new ReservaRecusada(
        "status",
        "Esta reserva não pode mais ser cancelada por aqui. Fale com a loja.",
      );
    return gravarStatus(tx, r, "cancelada", "cancelada pelo cliente", agora);
  });
}

const gravarStatus = async (
  tx: Transacao,
  r: Linha,
  status: StatusDaReserva,
  evento: string,
  agora = new Date(),
) =>
  paraReserva(
    await tx.linksReserva.update({
      where: { id: r.id },
      data: {
        status,
        historico: [
          ...(r.historico as Prisma.JsonArray),
          { quando: agora.toISOString(), evento },
        ],
      },
    }),
  );

// ---------------------------------------------------------------- equipe

/** O que está publicado nesta unidade, no ar ou não: é o que vale para as reservas. */
export async function paginaDaEquipe(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  const p = await db.linksPagina.findUnique({
    where: { organizacaoId_unidadeId: escopo },
  });
  if (!p?.revisao)
    throw new ErroLinks("Publique a página antes de cuidar das reservas.");
  return {
    ...escopo,
    cfg: p.conteudo as unknown as ConfiguracaoDoSite,
    canalAvisosId: p.canalAvisosId,
  };
}

export async function lerReservaDaEquipe(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  const r = await db.linksReserva.findFirst({ where: { ...escopo, id } });
  if (!r) throw new ErroLinks("Reserva não encontrada.");
  return paraReserva(r);
}

async function auditar(
  tx: Transacao,
  ctx: ContextoSessao,
  escopo: EscopoLinks,
  entidade: string,
  entidadeId: string,
  acao: "CRIOU" | "ALTEROU" | "EXCLUIU",
  depois?: Prisma.InputJsonObject,
) {
  await tx.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade,
      entidadeId,
      acao,
      valoresDepois: depois,
    },
  });
}

const EVENTO: Record<StatusDaReserva, string> = {
  solicitada: "recebida",
  confirmada: "confirmada",
  cancelada: "cancelada",
  compareceu: "o cliente veio",
  nao_compareceu: "o cliente não veio",
};

export async function mudarReserva(
  ctx: ContextoSessao,
  id: string,
  para: StatusDaReserva,
): Promise<Reserva> {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  return db.$transaction(async (tx) => {
    await travarUnidade(tx, escopo);
    const r = await tx.linksReserva.findFirst({ where: { ...escopo, id } });
    if (!r) throw new ErroLinks("Reserva não encontrada.");
    if (!podeMudar(r.status as StatusDaReserva, para))
      throw new ErroLinks(
        "A situação desta reserva já mudou. Atualize a página e confira.",
      );
    const nova = await gravarStatus(
      tx,
      r,
      para,
      `${EVENTO[para]}, por ${ctx.usuario.nome}`,
    );
    await auditar(tx, ctx, escopo, "LinksReserva", id, "ALTEROU", {
      codigo: r.codigo,
      de: r.status,
      para,
    });
    return nova;
  });
}

export async function reservasDoDia(ctx: ContextoSessao, data: string) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  const [linhas, outras] = await Promise.all([
    db.linksReserva.findMany({
      where: { ...escopo, data },
      orderBy: [{ inicioMin: "asc" }, { criadoEm: "asc" }],
      include: { avisos: { orderBy: { quando: "asc" } } },
    }),
    liveReservationsOfDay(db, escopo, data),
  ]);
  return {
    reservas: linhas.map(({ avisos, ...r }) => ({
      reserva: paraReserva(r),
      avisos,
    })),
    /** Feitas pelo atendimento; quem cuida delas é a tela de atendimento. */
    peloAtendimento: outras,
  };
}

export async function listarBloqueios(ctx: ContextoSessao, desde: string) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  return db.linksBloqueio.findMany({
    where: { ...escopo, data: { gte: desde } },
    orderBy: [{ data: "asc" }, { inicio: "asc" }],
    take: 200,
  });
}

export async function criarBloqueio(
  ctx: ContextoSessao,
  cfg: ConfiguracaoDoSite,
  b: {
    lojaId: string;
    data: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
  },
) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  const erro = validarBloqueio(
    b,
    cfg.lojas.filter((l) => l.reservas?.ativa).map((l) => l.id),
  );
  if (erro) throw new ErroLinks(erro);
  await db.$transaction(async (tx) => {
    await travarUnidade(tx, escopo);
    const { id } = await tx.linksBloqueio.create({
      data: {
        ...escopo,
        lojaId: b.lojaId,
        data: b.data,
        inicio: b.inicio || null,
        fim: b.fim || null,
        motivo: b.motivo?.trim() || null,
        criadoPor: ctx.usuario.nome,
      },
    });
    await auditar(tx, ctx, escopo, "LinksBloqueio", id, "CRIOU", {
      data: b.data,
      inicio: b.inicio ?? null,
      fim: b.fim ?? null,
    });
  });
}

export async function removerBloqueio(ctx: ContextoSessao, id: string) {
  const escopo = await exigirEscopo(ctx, "links.reservas");
  await db.$transaction(async (tx) => {
    const { count } = await tx.linksBloqueio.deleteMany({
      where: { ...escopo, id },
    });
    if (!count) throw new ErroLinks("Este bloqueio já foi retirado.");
    await auditar(tx, ctx, escopo, "LinksBloqueio", id, "EXCLUIU");
  });
}
