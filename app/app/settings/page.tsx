import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import SettingsClient from "./SettingsClient";

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const user = await (prisma.user as any).findUnique({
    where: { id: session.userId },
    select: { name: true, displayName: true, email: true, aiModel: true, username: true, publicBio: true, isPublic: true },
  }) as any;

  if (!user) redirect("/login");

  return (
    <SettingsClient
      name={user.name ?? ""}
      email={user.email}
      displayName={user.displayName ?? ""}
      aiEnabled={(user.aiModel as string) !== "disabled"}
      username={user.username ?? ""}
      publicBio={user.publicBio ?? ""}
      isPublic={user.isPublic ?? false}
    />
  );
}
