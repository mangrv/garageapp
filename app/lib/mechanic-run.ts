// Mechanic analysis: queue → run (after the HTTP response) → versioned report.
// State lives in the database (RepairReport.status), so a refresh or reconnect just polls.
// If the app restarts mid-run, the reaper marks stale reports failed and returns the check.
import { prisma } from "@/lib/prisma";
import { getCarAccessLevel, type AccessLevel } from "@/lib/sharedAccess";
import { mechanicEnabledFor } from "@/lib/mechanic-launch";
import { callGarageAIText, getGarageAIConfig, parseJsonObjectFromModelText, AIUnavailableError } from "@/lib/ai-provider";
import { trackServerMatomoEvent } from "@/lib/matomo-server";
import {
  MECHANIC_PROMPT, MECHANIC_PROMPT_VERSION, InvalidReportError, buildUserMessage, maxSafety, normalizeReport,
  type FollowUpAnswer, type MechanicIntake, type MechanicReport, type SafetyLevel, type VehicleContext,
} from "@/lib/mechanic-report";
import { screenSafety } from "@/lib/mechanic-safety";
import { commitCheck, releaseCheck, reserveInTx } from "@/lib/mechanic-credits";

const STALE_MS = 3 * 60 * 1000;

/** Access to a car for Mechanic: owner and full-access connections manage; view-only reads. */
export async function carAccess(userId: string, carId: string): Promise<{ car: any; level: AccessLevel } | null> {
  if (!(await mechanicEnabledFor(userId))) return null; // launch switch: behaves as "not found"
  const car = await prisma.car.findUnique({ where: { id: carId } });
  if (!car?.userId) return null;
  const level = await getCarAccessLevel(userId, car.userId);
  return level === "none" ? null : { car, level };
}

export async function caseAccess(userId: string, caseId: string) {
  const c = await (prisma as any).repairCase.findUnique({ where: { id: caseId } });
  if (!c) return null;
  const a = await carAccess(userId, c.carId);
  return a ? { repairCase: c, car: a.car, level: a.level } : null;
}

export async function vehicleContext(car: any): Promise<VehicleContext> {
  const recent = await prisma.serviceRecord.findMany({
    where: { carId: car.id },
    orderBy: { serviceDate: "desc" },
    take: 6,
    select: { title: true, serviceDate: true, mileage: true },
  });
  return {
    label: [car.year, car.make, car.model, car.trim].filter(Boolean).join(" "),
    assetType: car.assetType,
    mileage: car.mileage ?? null,
    transmission: car.transmission ?? null,
    recentService: recent.map((r: any) => ({ title: r.title, date: new Date(r.serviceDate).toISOString().slice(0, 10), mileage: r.mileage ?? null })),
  };
}

export class AnalysisInProgressError extends Error {
  reportId: string;
  constructor(reportId: string) { super("in_progress"); this.reportId = reportId; this.name = "AnalysisInProgressError"; }
}

/**
 * Creates a queued report version and reserves one check, atomically.
 * Same idempotency key → returns the existing report (no second charge).
 * Throws NoCreditsError or AnalysisInProgressError.
 */
export async function queueAnalysis(opts: {
  repairCase: any; car: any; userId: string; idempotencyKey: string; answers: FollowUpAnswer[]; lang: "en" | "es";
}) {
  const existing = await (prisma as any).repairReport.findUnique({ where: { idempotencyKey: opts.idempotencyKey } });
  if (existing) {
    if (existing.caseId !== opts.repairCase.id) throw new Error("idempotency_key_reused");
    return { report: existing, created: false };
  }
  const intake = opts.repairCase.intake as MechanicIntake;
  const vehicle = await vehicleContext(opts.car);
  const screen = screenSafety(intake.description, intake.shopSaid, intake.codes, ...opts.answers.map((a) => a.answer));

  const report = await prisma.$transaction(async (tx: any) => {
    // One analysis at a time per case: serialize concurrent submits on this case, then check.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"case:" + opts.repairCase.id}))`;
    const running = await tx.repairReport.findFirst({ where: { caseId: opts.repairCase.id, status: { in: ["queued", "running"] } } });
    if (running) throw new AnalysisInProgressError(running.id);
    const last = await tx.repairReport.findFirst({ where: { caseId: opts.repairCase.id }, orderBy: { version: "desc" }, select: { version: true } });
    const r = await tx.repairReport.create({
      data: {
        caseId: opts.repairCase.id,
        version: (last?.version ?? 0) + 1,
        status: "queued",
        input: { vehicle, intake, answers: opts.answers, lang: opts.lang },
        prescreen: screen.level,
        requestedById: opts.userId,
        idempotencyKey: opts.idempotencyKey,
        promptVersion: MECHANIC_PROMPT_VERSION,
      },
    });
    await reserveInTx(tx, opts.userId, r.id);
    return r;
  });
  return { report, created: true };
}

/** Runs one queued report. Safe to call twice: only the first caller claims it. */
export async function runReport(reportId: string) {
  const claimed = await (prisma as any).repairReport.updateMany({
    where: { id: reportId, status: "queued" },
    data: { status: "running", startedAt: new Date() },
  });
  if (claimed.count === 0) return;
  const r = await (prisma as any).repairReport.findUnique({ where: { id: reportId } });
  const input = r.input as { vehicle: VehicleContext; intake: MechanicIntake; answers: FollowUpAnswer[]; lang: "en" | "es" };
  const started = Date.now();
  try {
    // One automatic retry (no extra charge) if the answer is unusable, or if it calls a
    // description "off-topic" even though the safety rules recognized a vehicle problem.
    let report: MechanicReport | null = null;
    for (let attempt = 1; attempt <= 2 && !report; attempt++) {
      try {
        const text = await callGarageAIText({
          feature: "mechanic",
          userId: r.requestedById,
          system: MECHANIC_PROMPT,
          prompt: buildUserMessage(input.vehicle, input.intake, input.answers, input.lang),
          json: true,
        });
        const parsed = normalizeReport(parseJsonObjectFromModelText(text));
        if (parsed.offTopic && r.prescreen) throw new InvalidReportError("off-topic despite safety match");
        report = parsed;
      } catch (e: any) {
        const retryable = e?.name === "InvalidReportError" || e instanceof SyntaxError;
        if (!retryable || attempt === 2) throw e;
        console.warn("Mechanic analysis: retrying after unusable answer:", e?.message);
      }
    }
    if (!report) throw new InvalidReportError("no report");

    // The rule screen can only raise the level, never be lowered by the model.
    if (!report.offTopic && r.prescreen) {
      const screen = screenSafety(input.intake.description, input.intake.shopSaid, input.intake.codes, ...input.answers.map((a) => a.answer));
      const effective = maxSafety(report.safety.level, r.prescreen as SafetyLevel);
      if (effective !== report.safety.level && screen.message) {
        report.safety = { level: effective, message: screen.message[input.lang], source: "rules" };
      }
    }

    await prisma.$transaction([
      (prisma as any).repairReport.update({
        where: { id: reportId },
        data: { status: "done", result: report, model: getGarageAIConfig().model, finishedAt: new Date() },
      }),
      (prisma as any).repairCase.update({
        where: { id: r.caseId },
        data: report.offTopic ? {} : { latestReportId: reportId, safetyLevel: report.safety.level },
      }),
    ]);
    // Off-topic and "tell me more" answers (no causes) don't use a check.
    if (report.offTopic || report.causes.length === 0) await releaseCheck(reportId); else await commitCheck(reportId);
    void trackServerMatomoEvent({
      category: "Mechanic", action: report.offTopic ? "analysis_off_topic" : "analysis_completed",
      name: input.intake.quote ? "with_quote" : "symptom", value: Math.round((Date.now() - started) / 1000),
      userId: r.requestedById, path: "/api/repair-cases/analyze",
    });
  } catch (err: any) {
    const code = err instanceof AIUnavailableError ? err.reason
      : err?.name === "TimeoutError" || err?.name === "AbortError" ? "timeout"
      : err?.name === "InvalidReportError" || err instanceof SyntaxError ? "invalid_output"
      : "ai_error";
    console.error("Mechanic analysis failed:", code, err?.message ?? err);
    await (prisma as any).repairReport.update({ where: { id: reportId }, data: { status: "failed", error: code, finishedAt: new Date() } });
    await releaseCheck(reportId);
    void trackServerMatomoEvent({ category: "Mechanic", action: "analysis_failed", name: code, userId: r.requestedById, path: "/api/repair-cases/analyze" });
  }
}

/** Fails reports stuck in queued/running (e.g. app restarted) and returns their checks. */
export async function reapStaleReports() {
  const cutoff = new Date(Date.now() - STALE_MS);
  const stale = await (prisma as any).repairReport.findMany({
    where: { status: { in: ["queued", "running"] }, createdAt: { lt: cutoff } },
    select: { id: true },
    take: 50,
  });
  for (const s of stale) {
    const n = await (prisma as any).repairReport.updateMany({
      where: { id: s.id, status: { in: ["queued", "running"] } },
      data: { status: "failed", error: "timeout", finishedAt: new Date() },
    });
    if (n.count) await releaseCheck(s.id);
  }
}
