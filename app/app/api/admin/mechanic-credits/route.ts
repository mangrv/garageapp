import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { adminGrant, FEATURE } from "@/lib/mechanic-credits";
import { trackServerMatomoEvent } from "@/lib/matomo-server";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { role: true } });
  return (user as any)?.role === "admin" ? session : null;
}

// GET ?q=: users with their Mechanic balance, used checks and recent admin grants.
export async function GET(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  const users = await (prisma.user as any).findMany({
    where: q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {},
    select: { id: true, email: true, name: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const ids = users.map((u: any) => u.id);
  const [sums, commits, grants] = await Promise.all([
    (prisma as any).aiCreditLedger.groupBy({ by: ["userId"], where: { userId: { in: ids }, feature: FEATURE }, _sum: { delta: true } }),
    (prisma as any).aiCreditLedger.groupBy({ by: ["userId"], where: { userId: { in: ids }, feature: FEATURE, kind: "commit" }, _count: { _all: true } }),
    (prisma as any).aiCreditLedger.findMany({ where: { userId: { in: ids }, feature: FEATURE, kind: "admin_grant" }, orderBy: { createdAt: "desc" }, take: 100,
      select: { userId: true, delta: true, note: true, createdAt: true } }),
  ]);
  const sum = new Map(sums.map((s: any) => [s.userId, s._sum.delta ?? 0]));
  const used = new Map(commits.map((c: any) => [c.userId, c._count._all]));
  return NextResponse.json({
    users: users.map((u: any) => ({
      ...u,
      // Users who never opened Mechanic have no intro row yet; they will get the free checks on first use.
      balance: sum.has(u.id) ? sum.get(u.id) : null,
      used: used.get(u.id) ?? 0,
      grants: grants.filter((g: any) => g.userId === u.id).slice(0, 5),
    })),
  });
}

// POST { userId, amount, note }: grant (or with a negative amount, remove) checks.
export async function POST(req: NextRequest) {
  const session = await requireAdmin();
  if (!session) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const target = await prisma.user.findUnique({ where: { id: String(body?.userId || "") }, select: { id: true } });
  if (!target) return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  try {
    const balance = await adminGrant(session.userId, target.id, Number(body?.amount), typeof body?.note === "string" ? body.note.slice(0, 200) : null);
    void trackServerMatomoEvent({ category: "Mechanic", action: "admin_grant", value: Number(body?.amount), userId: session.userId, path: "/api/admin/mechanic-credits" });
    return NextResponse.json({ balance });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "grant_failed" }, { status: 400 });
  }
}
