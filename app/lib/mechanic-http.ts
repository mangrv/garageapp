// Shared HTTP handling for starting a Mechanic analysis (new case or re-check).
import { NextResponse, after } from "next/server";
import { NoCreditsError, getCredits } from "@/lib/mechanic-credits";
import { AnalysisInProgressError, queueAnalysis, reapStaleReports, runReport } from "@/lib/mechanic-run";
import { screenSafety } from "@/lib/mechanic-safety";
import type { FollowUpAnswer, MechanicIntake } from "@/lib/mechanic-report";

export function publicReport(r: any) {
  return {
    id: r.id, version: r.version, status: r.status, result: r.result ?? null, error: r.error ?? null,
    prescreen: r.prescreen ?? null, createdAt: r.createdAt, finishedAt: r.finishedAt ?? null,
    answers: (r.input?.answers ?? []) as FollowUpAnswer[],
  };
}

export function cleanAnswers(v: unknown): FollowUpAnswer[] {
  return (Array.isArray(v) ? v : [])
    .map((a: any) => ({ question: String(a?.question ?? "").trim().slice(0, 200), answer: String(a?.answer ?? "").trim().slice(0, 400) }))
    .filter((a) => a.question && a.answer)
    .slice(0, 5);
}

/** Free, immediate safety guidance for the browser (shown before and while the AI runs). */
export function screenFor(intake: MechanicIntake, answers: FollowUpAnswer[] = []) {
  return screenSafety(intake.description, intake.shopSaid, intake.codes, ...answers.map((a) => a.answer));
}

export async function startAnalysis(opts: {
  repairCase: any; car: any; userId: string; idempotencyKey: unknown; answers: FollowUpAnswer[]; lang: "en" | "es";
}) {
  const key = typeof opts.idempotencyKey === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(opts.idempotencyKey) ? opts.idempotencyKey : null;
  if (!key) return NextResponse.json({ error: "idempotency_key_required" }, { status: 400 });
  // AI coverage is cars/trucks for now; other assets can keep manual cases.
  if (opts.car.assetType !== "vehicle") return NextResponse.json({ error: "unsupported_asset" }, { status: 422 });
  await reapStaleReports();
  const screen = screenFor(opts.repairCase.intake as MechanicIntake, opts.answers);
  try {
    const { report, created } = await queueAnalysis({ ...opts, idempotencyKey: key });
    if (created) after(() => runReport(report.id));
    return NextResponse.json(
      { report: publicReport(report), screen, credits: await getCredits(opts.userId) },
      { status: created ? 202 : 200 },
    );
  } catch (e) {
    if (e instanceof NoCreditsError) {
      return NextResponse.json({ error: "no_credits", screen, credits: await getCredits(opts.userId) }, { status: 402 });
    }
    if (e instanceof AnalysisInProgressError) {
      return NextResponse.json({ error: "in_progress", reportId: e.reportId, screen }, { status: 409 });
    }
    throw e;
  }
}
