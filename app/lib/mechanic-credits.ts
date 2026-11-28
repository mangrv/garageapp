// Mechanic check allowance (commercial entitlement), kept separate from AI fair-use limits.
//
// Append-only ledger (AiCreditLedger). Balance = sum of deltas:
//   grants (+N): intro_grant, admin_grant, later purchase / subscription_period
//   reserve (-1) when an analysis is queued; release (+1) if it fails, times out, is invalid or off-topic
//   commit (0) records that a reserved check was actually used (a valid report was saved)
//   expire (-N) will be written by the future subscription period job.
// A per-user Postgres advisory lock serializes reservations, so concurrent submissions can't overspend.
import { prisma } from "@/lib/prisma";

export const FEATURE = "mechanic_check";
export const INTRO_CHECKS = Math.max(0, parseInt(process.env.MECHANIC_FREE_CHECKS || "3", 10) || 0);

export class NoCreditsError extends Error {
  constructor() { super("no_credits"); this.name = "NoCreditsError"; }
}

type Tx = any; // Prisma transaction client

async function lockUser(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"mechanic:" + userId}))`;
}

async function ensureIntro(tx: Tx, userId: string) {
  if (INTRO_CHECKS <= 0) return;
  await tx.aiCreditLedger.createMany({
    data: [{ userId, feature: FEATURE, kind: "intro_grant", delta: INTRO_CHECKS, sourceType: "intro", sourceId: userId, note: "Free checks for new accounts" }],
    skipDuplicates: true,
  });
}

async function sumBalance(tx: Tx, userId: string) {
  const agg = await tx.aiCreditLedger.aggregate({ where: { userId, feature: FEATURE }, _sum: { delta: true } });
  return agg._sum.delta ?? 0;
}

/** Balance and usage for display. Creates the intro grant on first look. */
export async function getCredits(userId: string) {
  return prisma.$transaction(async (tx: Tx) => {
    await lockUser(tx, userId);
    await ensureIntro(tx, userId);
    const balance = await sumBalance(tx, userId);
    const used = await tx.aiCreditLedger.count({ where: { userId, feature: FEATURE, kind: "commit" } });
    const reserved = await tx.aiCreditLedger.count({ where: { userId, feature: FEATURE, kind: "reserve" } });
    const released = await tx.aiCreditLedger.count({ where: { userId, feature: FEATURE, kind: "release" } });
    return { balance, used, pending: Math.max(0, reserved - released - used) };
  });
}

/** Reserves one check for a report inside the caller's transaction. Throws NoCreditsError. */
export async function reserveInTx(tx: Tx, userId: string, reportId: string) {
  await lockUser(tx, userId);
  await ensureIntro(tx, userId);
  if ((await sumBalance(tx, userId)) < 1) throw new NoCreditsError();
  await tx.aiCreditLedger.create({ data: { userId, feature: FEATURE, kind: "reserve", delta: -1, sourceType: "report", sourceId: reportId } });
}

async function settle(reportId: string, kind: "commit" | "release") {
  await prisma.$transaction(async (tx: Tx) => {
    const reserve = await tx.aiCreditLedger.findUnique({ where: { sourceType_sourceId_kind: { sourceType: "report", sourceId: reportId, kind: "reserve" } } });
    if (!reserve) return;
    await lockUser(tx, reserve.userId);
    const done = await tx.aiCreditLedger.findFirst({ where: { sourceType: "report", sourceId: reportId, kind: { in: ["commit", "release"] } } });
    if (done) return; // already settled (idempotent)
    await tx.aiCreditLedger.create({
      data: { userId: reserve.userId, feature: FEATURE, kind, delta: kind === "release" ? 1 : 0, sourceType: "report", sourceId: reportId },
    });
  });
}

/** A valid report was saved: the reserved check is used. */
export const commitCheck = (reportId: string) => settle(reportId, "commit");
/** Failed / timed out / invalid / off-topic: give the reserved check back. */
export const releaseCheck = (reportId: string) => settle(reportId, "release");

/** Admin grant. Never bypasses AI fair-use limits. */
export async function adminGrant(adminId: string, userId: string, amount: number, note: string | null) {
  const n = Math.trunc(amount);
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 1000) throw new Error("invalid_amount");
  return prisma.$transaction(async (tx: Tx) => {
    await lockUser(tx, userId);
    await ensureIntro(tx, userId);
    if (n < 0 && (await sumBalance(tx, userId)) + n < 0) throw new Error("would_go_negative");
    await tx.aiCreditLedger.create({
      data: { userId, feature: FEATURE, kind: "admin_grant", delta: n, sourceType: "admin", sourceId: `${adminId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`, note, createdById: adminId },
    });
    return sumBalance(tx, userId);
  });
}
