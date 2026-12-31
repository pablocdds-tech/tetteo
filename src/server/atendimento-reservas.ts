import type { Prisma } from "@prisma/client";
type Scope = { organizationId: string; storeId: string; accountId: string };
export async function sharedBookingSlot(
  tx: Prisma.TransactionClient,
  scope: Scope,
  date: string,
  time: string,
  createAccountSlot = false,
) {
  const account = await tx.avChannelAccount.findFirst({
    where: {
      id: scope.accountId,
      organizationId: scope.organizationId,
      storeId: scope.storeId,
    },
    select: { mode: true },
  });
  if (!account) return null;
  if (account.mode === "DEMO")
    return tx.avReservationSlot.findFirst({
      where: { ...scope, date, time, enabled: true },
    });
  const capacity = await tx.avBookingCapacity.findUnique({
    where: {
      organizationId_storeId_date_time: {
        organizationId: scope.organizationId,
        storeId: scope.storeId,
        date,
        time,
      },
    },
  });
  if (!capacity?.enabled) return null;
  if (!createAccountSlot) return { ...capacity, accountId: scope.accountId };
  return tx.avReservationSlot.upsert({
    where: { accountId_date_time: { accountId: scope.accountId, date, time } },
    create: {
      ...scope,
      date,
      time,
      capacity: capacity.capacity,
      enabled: true,
    },
    update: { capacity: capacity.capacity, enabled: true },
  });
}
export async function bookingCapacityLock(
  tx: Prisma.TransactionClient,
  scope: Scope,
  date: string,
  time: string,
) {
  const account = await tx.avChannelAccount.findUniqueOrThrow({
    where: { id: scope.accountId },
    select: { mode: true },
  });
  const key =
    account.mode === "DEMO"
      ? `virtual-slot:${scope.accountId}:${date}:${time}`
      : unitDayKey(
          { organizacaoId: scope.organizationId, unidadeId: scope.storeId },
          date,
        );
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`;
}
type UnitScope = { organizacaoId: string; unidadeId: string };
/** Por dia, e não por horário: quem chega às 19h ainda ocupa a mesa às 19h30. */
const unitDayKey = (scope: UnitScope, date: string) =>
  `av:capacity:${scope.organizacaoId}:${scope.unidadeId}:${date}`;
/** A mesma trava do atendimento, para quem reserva por fora de um canal. */
export async function unitCapacityLock(
  tx: Prisma.TransactionClient,
  scope: UnitScope,
  date: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${unitDayKey(scope, date)},0))`;
}
/** O que o atendimento já confirmou no dia, sem dado de quem reservou. */
export async function liveReservationsOfDay(
  tx: Prisma.TransactionClient,
  scope: UnitScope,
  date: string,
) {
  const rows = await tx.avReservation.findMany({
    where: {
      organizationId: scope.organizacaoId,
      storeId: scope.unidadeId,
      status: "CONFIRMED",
      account: { mode: { in: ["META", "EVOLUTION"] } },
      slot: { date },
    },
    select: { partySize: true, slot: { select: { time: true } } },
  });
  return rows.map((r) => ({ hora: r.slot.time, pessoas: r.partySize }));
}
export async function bookedPartySize(
  tx: Prisma.TransactionClient,
  scope: Scope,
  date: string,
  time: string,
  excludeId?: string,
) {
  const account = await tx.avChannelAccount.findUniqueOrThrow({
    where: { id: scope.accountId },
    select: { mode: true },
  });
  const used = await tx.avReservation.aggregate({
    where: {
      organizationId: scope.organizationId,
      storeId: scope.storeId,
      status: "CONFIRMED",
      ...(excludeId ? { id: { not: excludeId } } : {}),
      ...(account.mode === "DEMO"
        ? { accountId: scope.accountId }
        : { account: { mode: { in: ["META", "EVOLUTION"] } } }),
      slot: { date, time },
    },
    _sum: { partySize: true },
  });
  const assistant = used._sum.partySize ?? 0;
  if (account.mode === "DEMO") return assistant;
  // As reservas da página de links ocupam o mesmo salão, do começo ao fim. A
  // grade do atendimento não diz quanto a mesa dura: vale a duração da página.
  const [h, m] = time.split(":").map(Number);
  const start = h * 60 + m;
  const page = await tx.linksReserva.findMany({
    where: {
      organizacaoId: scope.organizationId,
      unidadeId: scope.storeId,
      data: date,
      status: { in: ["solicitada", "confirmada", "compareceu"] },
    },
    select: { pessoas: true, inicioMin: true, fimMin: true },
  });
  return page
    .filter((r) => Math.abs(start - r.inicioMin) < r.fimMin - r.inicioMin)
    .reduce((total, r) => total + r.pessoas, assistant);
}
export async function setLiveBookingCapacity(
  tx: Prisma.TransactionClient,
  scope: Scope,
  data: { date: string; time: string; capacity: number; enabled: boolean },
) {
  await bookingCapacityLock(tx, scope, data.date, data.time);
  const used = await bookedPartySize(tx, scope, data.date, data.time);
  if (used > data.capacity)
    throw Object.assign(
      new Error(
        "A capacidade é menor que as reservas confirmadas nos canais da unidade.",
      ),
      { status: 409 },
    );
  return tx.avBookingCapacity.upsert({
    where: {
      organizationId_storeId_date_time: {
        organizationId: scope.organizationId,
        storeId: scope.storeId,
        date: data.date,
        time: data.time,
      },
    },
    create: {
      organizationId: scope.organizationId,
      storeId: scope.storeId,
      ...data,
    },
    update: {
      capacity: data.capacity,
      enabled: data.enabled,
      version: { increment: 1 },
    },
  });
}
