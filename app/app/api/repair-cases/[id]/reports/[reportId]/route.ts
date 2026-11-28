import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { caseAccess, reapStaleReports, runReport } from "@/lib/mechanic-run";
import { publicReport } from "@/lib/mechanic-http";
import { getCredits } from "@/lib/mechanic-credits";

export const dynamic = "force-dynamic";

// GET: poll one report version (status queued → running → done | failed).
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; reportId: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, reportId } = await params;
  const a = await caseAccess(session.userId, id);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await reapStaleReports();
  const r = await (prisma as any).repairReport.findFirst({ where: { id: reportId, caseId: id } });
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // If the background run never started (e.g. the process restarted before it began), start it.
  // runReport claims the row atomically, so this can never run the same report twice.
  if (r.status === "queued" && Date.now() - new Date(r.createdAt).getTime() > 10_000) after(() => runReport(r.id));
  const done = r.status === "done" || r.status === "failed";
  return NextResponse.json({ report: publicReport(r), ...(done ? { credits: await getCredits(session.userId) } : {}) });
}
