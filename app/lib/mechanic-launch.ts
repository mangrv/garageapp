// Launch switch for Mechanic. Until the safety review is done, only admins can use it:
//   MECHANIC_ACCESS=admins (default) → admins only; public /check page and homepage links hidden
//   MECHANIC_ACCESS=all              → every signed-in user; public pages shown
// Changing it needs only an env change and container restart, no rebuild.
import { prisma } from "@/lib/prisma";

export function mechanicPublic() {
  return (process.env.MECHANIC_ACCESS || "admins").toLowerCase() === "all";
}

export async function mechanicEnabledFor(userId: string | null | undefined) {
  if (mechanicPublic()) return !!userId;
  if (!userId) return false;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  return (u as any)?.role === "admin";
}
