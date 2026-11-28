import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { caseAccess, reapStaleReports } from "@/lib/mechanic-run";
import { getCredits } from "@/lib/mechanic-credits";
import { publicReport } from "@/lib/mechanic-http";
import CaseClient from "./CaseClient";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string; caseId: string }> }) {
  const session = await requireSession();
  const { id, caseId } = await params;
  await reapStaleReports();
  const a = await caseAccess(session.userId, caseId);
  if (!a || a.repairCase.carId !== id) redirect(`/cars/${id}/mechanic`);

  const [reports, credits, user] = await Promise.all([
    (prisma as any).repairReport.findMany({ where: { caseId }, orderBy: { version: "desc" } }),
    getCredits(session.userId),
    (prisma.user as any).findUnique({ where: { id: session.userId }, select: { laborRate: true } }),
  ]);

  return (
    <CaseClient
      carId={id}
      initialCase={JSON.parse(JSON.stringify(a.repairCase))}
      initialReports={JSON.parse(JSON.stringify(reports.map(publicReport)))}
      canManage={a.level === "full"}
      initialCredits={credits}
      initialRate={user?.laborRate ?? null}
    />
  );
}
