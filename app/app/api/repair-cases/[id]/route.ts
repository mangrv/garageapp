import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { caseAccess, reapStaleReports } from "@/lib/mechanic-run";
import { getCredits } from "@/lib/mechanic-credits";
import { publicReport } from "@/lib/mechanic-http";
import { LIMITS } from "@/lib/mechanic-report";

export const dynamic = "force-dynamic";

const STATUSES = ["open", "resolved", "closed"];
const DECISIONS = ["undecided", "diy", "shop", "second_opinion", "monitor"];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await reapStaleReports();
  const a = await caseAccess(session.userId, id);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const [reports, quotes] = await Promise.all([
    (prisma as any).repairReport.findMany({ where: { caseId: id }, orderBy: { version: "desc" } }),
    (prisma as any).repairQuote.findMany({ where: { caseId: id }, orderBy: { createdAt: "desc" } }),
  ]);
  return NextResponse.json({
    case: a.repairCase,
    reports: reports.map(publicReport),
    quotes,
    access: a.level,
    credits: await getCredits(session.userId),
  });
}

// PATCH: title, status (open/resolved/closed), decision. Full access only.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const a = await caseAccess(session.userId, id);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (a.level !== "full") return NextResponse.json({ error: "read_only" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim()) data.title = body.title.trim().slice(0, LIMITS.title);
  if (STATUSES.includes(body.status)) data.status = body.status;
  if (DECISIONS.includes(body.decision)) data.decision = body.decision;
  if (!Object.keys(data).length) return NextResponse.json({ error: "nothing_to_update" }, { status: 400 });
  const updated = await (prisma as any).repairCase.update({ where: { id }, data });
  return NextResponse.json({ case: updated });
}
