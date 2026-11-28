import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { caseAccess } from "@/lib/mechanic-run";
import { cleanAnswers, startAnalysis } from "@/lib/mechanic-http";

export const dynamic = "force-dynamic";

// POST: run (or re-run with follow-up answers) the analysis. Creates a new report version;
// earlier versions are never changed. Full access; the requesting account's check is used.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const a = await caseAccess(session.userId, id);
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (a.level !== "full") return NextResponse.json({ error: "read_only" }, { status: 403 });
  if (a.repairCase.status !== "open") return NextResponse.json({ error: "case_not_open" }, { status: 409 });
  const body = await req.json().catch(() => ({}));
  return startAnalysis({
    repairCase: a.repairCase,
    car: a.car,
    userId: session.userId,
    idempotencyKey: body?.idempotencyKey,
    answers: cleanAnswers(body?.answers),
    lang: body?.lang === "es" ? "es" : a.repairCase.lang === "es" ? "es" : "en",
  });
}
