"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Stethoscope, ArrowRight, ChevronRight } from "lucide-react";
import { useApp } from "@/app/providers/AppProviders";

type Vehicle = { id: string; label: string };
type OpenCase = { id: string; carId: string; title: string; safetyLevel: string | null };

const TXT = {
  en: {
    title: "Something wrong with your car?",
    body: "Describe what it's doing, or a repair quote you got. Mechanic explains the likely cause, what it should cost, and what to ask your shop.",
    cta: "Report an issue",
    pick: "Which vehicle?",
    add: "Add your car first",
    checks: (n: number) => `${n} free check${n === 1 ? "" : "s"} left`,
    open: (n: number) => `${n} open repair check${n === 1 ? "" : "s"}`,
  },
  es: {
    title: "¿Algo anda mal con tu carro?",
    body: "Describe lo que hace o una cotización que te dieron. Mecánico explica la causa probable, cuánto debería costar y qué preguntarle al taller.",
    cta: "Reportar un problema",
    pick: "¿Qué vehículo?",
    add: "Primero agrega tu carro",
    checks: (n: number) => `Te quedan ${n} revisi${n === 1 ? "ón" : "ones"} gratis`,
    open: (n: number) => `${n} revisi${n === 1 ? "ón abierta" : "ones abiertas"}`,
  },
};

const DOT: Record<string, string> = { stop: "bg-red-500", caution: "bg-[#f59e0b]", none: "bg-emerald-500", unknown: "bg-gray-500" };

/** Dashboard entry point for Mechanic: one of the first things a signed-in owner sees. */
export default function ReportIssueCard({ vehicles, openCases, balance }: { vehicles: Vehicle[]; openCases: OpenCase[]; balance: number | null }) {
  const { lang } = useApp();
  const t = TXT[lang === "es" ? "es" : "en"];
  const router = useRouter();
  const [carId, setCarId] = useState(vehicles[0]?.id ?? "");

  const go = () => { if (carId) router.push(`/cars/${carId}/mechanic`); };

  return (
    <section className="col-span-full rounded-2xl border border-gray-700/70 bg-gray-900 shadow-card p-5 sm:p-6">
      <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
        <span className="w-12 h-12 rounded-2xl bg-amber-900 text-amber-500 flex items-center justify-center shrink-0"><Stethoscope size={24} /></span>
        <div className="flex-1 min-w-0 space-y-1">
          <h2 className="text-xl font-bold text-white">{t.title}</h2>
          <p className="text-[15px] text-gray-500 leading-relaxed">{t.body}</p>
          {balance !== null && <p className="text-xs font-semibold text-amber-500">{t.checks(balance)}</p>}
        </div>
        <div className="flex flex-col sm:flex-row gap-2 shrink-0 md:w-auto">
          {vehicles.length === 0 ? (
            <Link href="/cars/new" className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-6 font-semibold bg-amber-500 text-on-accent hover:bg-amber-600">
              {t.add} <ArrowRight size={18} />
            </Link>
          ) : (
            <>
              {vehicles.length > 1 && (
                <select aria-label={t.pick} value={carId} onChange={(e) => setCarId(e.target.value)}
                  className="h-12 bg-gray-800 border border-gray-700 rounded-full px-4 text-[15px] text-white max-w-full sm:max-w-[220px]">
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              )}
              <button type="button" onClick={go} className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-6 font-semibold bg-amber-500 text-on-accent hover:bg-amber-600 whitespace-nowrap">
                {t.cta} <ArrowRight size={18} />
              </button>
            </>
          )}
        </div>
      </div>
      {openCases.length > 0 && (
        <div className="mt-4 pt-3 border-t border-gray-800 space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">{t.open(openCases.length)}</p>
          <ul>
            {openCases.slice(0, 3).map((c) => (
              <li key={c.id}>
                <Link href={`/cars/${c.carId}/mechanic/${c.id}`} className="flex items-center gap-2 py-1.5 text-[15px] text-gray-300 hover:text-white">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${c.safetyLevel ? DOT[c.safetyLevel] : "bg-gray-700"}`} aria-hidden="true" />
                  <span className="truncate flex-1">{c.title}</span>
                  <ChevronRight size={16} className="text-gray-600 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
