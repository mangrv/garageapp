import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mechanicEnabledFor, mechanicPublic } from "@/lib/mechanic-launch";
import { getSession } from "@/lib/session";
import { INTRO_CHECKS } from "@/lib/mechanic-credits";
import PublicHeader from "@/app/components/public/PublicHeader";
import PublicFooter from "@/app/components/public/PublicFooter";
import CheckMarketing from "./CheckMarketing";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "GarageMeet Mechanic — understand what's wrong and what it should cost",
  description:
    "Describe what your car is doing, or the repair quote you got. Mechanic explains the likely causes, typical parts and shop prices, how hard it is to do yourself, and what to ask your shop.",
  alternates: { canonical: "/check" },
  openGraph: {
    title: "GarageMeet Mechanic",
    description: "Likely causes, fair prices and DIY difficulty for what your car is doing, before you approve the repair.",
    url: "/check",
  },
};

export default async function CheckPage() {
  const session = await getSession();
  // Before launch the product page is visible to admins only.
  if (!mechanicPublic() && !(await mechanicEnabledFor(session?.userId))) notFound();
  const body = <CheckMarketing signedIn={!!session} freeChecks={INTRO_CHECKS} />;
  if (session) return body;
  return (
    <div className="min-h-screen bg-gray-950 text-white overflow-x-hidden">
      <PublicHeader />
      {body}
      <PublicFooter />
    </div>
  );
}
