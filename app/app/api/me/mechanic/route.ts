import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { getCredits } from "@/lib/mechanic-credits";
import { mechanicEnabledFor } from "@/lib/mechanic-launch";

export const dynamic = "force-dynamic";

// GET: the signed-in user's Mechanic checks and saved labor rate.
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await mechanicEnabledFor(session.userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const user = await (prisma.user as any).findUnique({ where: { id: session.userId }, select: { laborRate: true } });
  return NextResponse.json({ credits: await getCredits(session.userId), laborRate: user?.laborRate ?? null });
}

// PATCH { laborRate }: remember the shop labor rate used for estimates (no AI, no check used).
export async function PATCH(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await mechanicEnabledFor(session.userId))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const rate = Math.round(Number(body?.laborRate));
  if (!Number.isFinite(rate) || rate < 40 || rate > 400) return NextResponse.json({ error: "invalid_rate" }, { status: 400 });
  await (prisma.user as any).update({ where: { id: session.userId }, data: { laborRate: rate } });
  return NextResponse.json({ laborRate: rate });
}
