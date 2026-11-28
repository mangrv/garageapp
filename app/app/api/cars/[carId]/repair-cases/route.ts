import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { carAccess } from "@/lib/mechanic-run";
import { getCredits } from "@/lib/mechanic-credits";
import { cleanIntake, needsClarification, suggestTitle, LIMITS } from "@/lib/mechanic-report";
import { publicReport, screenFor, startAnalysis } from "@/lib/mechanic-http";
import { trackServerMatomoEvent } from "@/lib/matomo-server";

export const dynamic = "force-dynamic";

// GET: cases for this vehicle (owner, full or view access)
export async function GET(_req: NextRequest, { params }: { params: Promise<{ carId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { carId } = await params;
  const access = await carAccess(session.userId, carId);
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const cases = await (prisma as any).repairCase.findMany({
    where: { carId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, kind: true, status: true, decision: true, safetyLevel: true, createdAt: true, updatedAt: true, latestReportId: true,
      reports: { orderBy: { version: "desc" }, take: 1, select: { status: true, version: true } } },
  });
  return NextResponse.json({ cases, access: access.level, credits: await getCredits(session.userId) });
}

// POST: create a case (full access). With analyze=true it also queues the first analysis.
export async function POST(req: NextRequest, { params }: { params: Promise<{ carId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { carId } = await params;
  const access = await carAccess(session.userId, carId);
  if (!access) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (access.level !== "full") return NextResponse.json({ error: "read_only" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const intake = cleanIntake(body);
  if ("error" in intake) return NextResponse.json(intake, { status: 400 });
  const lang = body?.lang === "es" ? "es" : "en";
  const analyze = body?.analyze === true;

  // Double submit (same idempotency key): return the case and report already created, no second charge.
  if (analyze && typeof body?.idempotencyKey === "string") {
    const prior = await (prisma as any).repairReport.findUnique({ where: { idempotencyKey: body.idempotencyKey }, include: { case: true } });
    if (prior) {
      if (prior.case.carId !== carId || prior.requestedById !== session.userId) return NextResponse.json({ error: "idempotency_key_reused" }, { status: 409 });
      return NextResponse.json({ case: prior.case, report: publicReport(prior), credits: await getCredits(session.userId) }, { status: 200 });
    }
  }

  if (analyze && access.car.assetType !== "vehicle") return NextResponse.json({ error: "unsupported_asset" }, { status: 422 });

  // Ask for more detail before spending a check on very thin input (free).
  if (analyze && !body?.force && needsClarification(intake)) {
    return NextResponse.json({ error: "too_vague", screen: screenFor(intake) }, { status: 422 });
  }

  const title = (typeof body?.title === "string" && body.title.trim() ? body.title.trim() : suggestTitle(intake)).slice(0, LIMITS.title);
  const repairCase = await (prisma as any).repairCase.create({
    data: { carId, createdById: session.userId, title, kind: intake.kind, lang, intake, status: "open" },
  });
  if (intake.quote || intake.shopSaid) {
    await (prisma as any).repairQuote.create({ data: { caseId: repairCase.id, total: intake.quote, shopSaid: intake.shopSaid || null } });
  }
  void trackServerMatomoEvent({ category: "Mechanic", action: "case_created", name: intake.kind, userId: session.userId, path: "/api/cars/:id/repair-cases" });

  if (!analyze) return NextResponse.json({ case: repairCase, screen: screenFor(intake) }, { status: 201 });
  const res = await startAnalysis({ repairCase, car: access.car, userId: session.userId, idempotencyKey: body?.idempotencyKey, answers: [], lang });
  // Always tell the browser which case was created, even if the analysis could not start.
  const data = await res.json();
  return NextResponse.json({ ...data, case: repairCase }, { status: res.status === 202 || res.status === 200 ? 201 : res.status });
}
