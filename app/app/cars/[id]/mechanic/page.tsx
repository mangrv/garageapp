import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/session";
import { carAccess } from "@/lib/mechanic-run";
import { getCredits } from "@/lib/mechanic-credits";
import MechanicWorkspace, { type CaseRow } from "./MechanicWorkspace";

export const dynamic = "force-dynamic";

export default async function MechanicPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ q?: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const { q } = await searchParams;
  const access = await carAccess(session.userId, id);
  if (!access) redirect("/dashboard");
  const car = access.car;

  const [cases, credits] = await Promise.all([
    (prisma as any).repairCase.findMany({
      where: { carId: id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, kind: true, status: true, decision: true, safetyLevel: true, updatedAt: true,
        reports: { orderBy: { version: "desc" }, take: 1, select: { status: true, version: true } } },
    }),
    getCredits(session.userId),
  ]);

  const rows: CaseRow[] = cases.map((c: any) => ({
    id: c.id, title: c.title, kind: c.kind, status: c.status, decision: c.decision, safetyLevel: c.safetyLevel,
    updatedAt: c.updatedAt.toISOString(), reportStatus: c.reports[0]?.status ?? null, version: c.reports[0]?.version ?? null,
  }));

  return (
    <MechanicWorkspace
      carId={id}
      vehicleLabel={[car.year, car.make, car.model, car.trim].filter(Boolean).join(" ")}
      mileage={car.mileage ?? null}
      canManage={access.level === "full"}
      supported={car.assetType === "vehicle"}
      initialCredits={credits}
      cases={rows}
      initialDescription={typeof q === "string" ? q.slice(0, 1500) : ""}
    />
  );
}
