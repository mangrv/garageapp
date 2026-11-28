"use client";

import Link from "next/link";
import { Stethoscope, Car, MessageSquareText, FileCheck2, ArrowRight } from "lucide-react";
import { useApp } from "@/app/providers/AppProviders";
import ReportView, { card } from "@/app/components/mechanic/ReportView";
import { SAMPLE_INTAKE, SAMPLE_REPORT, SAMPLE_VEHICLE } from "@/lib/mechanic-sample";

const M = {
  en: {
    eyebrow: "GarageMeet Mechanic",
    h1: "Know what's wrong, and what it should cost, before you pay.",
    lead: "Describe what your vehicle is doing, or the repair quote you got. Mechanic explains the likely causes in plain words, what parts and labor usually cost, how hard it is to do yourself, and what to ask your shop.",
    ctaFree: (n: number) => `Create a free account — ${n} checks included`,
    signIn: "Sign in",
    openGarage: "Open my garage",
    openHint: "Open a vehicle and choose the Mechanic tab.",
    how: "How it works",
    steps: [
      { t: "Add your vehicle", d: "Year, make and model (mileage helps). Mechanic uses your saved service history too." },
      { t: "Describe it", d: "What you hear, see, smell or feel, and when. Add what the shop said and the quote if you have one." },
      { t: "Get your report", d: "Safety first, then likely causes, DIY vs shop prices, difficulty, and questions for your shop." },
    ],
    sample: "Example report",
    sampleNote: "This is an example. Real reports are based on your vehicle and description.",
    youSaid: "Owner described",
    shopSaid: "Shop said",
    quote: "Quote",
    honest: "Honest both ways",
    honestBody: "Mechanic tells you when a quote looks fair as readily as when it looks high, and it separates \"is the price fair\" from \"is this repair actually needed\".",
    safety: "Safety comes first",
    safetyBody: "A built-in safety screen flags stop-driving situations immediately, and the AI can never downgrade it. Mechanic is not an inspection and never promises a vehicle is safe.",
    pricing: (n: number) => `A free account includes ${n} Mechanic checks. Your garage, service history and projects stay free.`,
  },
  es: {
    eyebrow: "GarageMeet Mecánico",
    h1: "Sepa qué tiene su carro y cuánto debería costar, antes de pagar.",
    lead: "Describe lo que hace tu vehículo o la cotización que te dieron. Mecánico explica las causas probables en palabras simples, lo que suelen costar piezas y mano de obra, qué tan difícil es hacerlo tú y qué preguntarle al taller.",
    ctaFree: (n: number) => `Crea una cuenta gratis — incluye ${n} revisiones`,
    signIn: "Iniciar sesión",
    openGarage: "Abrir mi garaje",
    openHint: "Abre un vehículo y elige la pestaña Mecánico.",
    how: "Cómo funciona",
    steps: [
      { t: "Agrega tu vehículo", d: "Año, marca y modelo (el millaje ayuda). Mecánico también usa tu historial de servicio." },
      { t: "Descríbelo", d: "Qué oyes, ves, hueles o sientes, y cuándo. Agrega lo que dijo el taller y la cotización si la tienes." },
      { t: "Recibe tu reporte", d: "Primero la seguridad, luego causas probables, precios hazlo-tú vs taller, dificultad y preguntas para el taller." },
    ],
    sample: "Reporte de ejemplo",
    sampleNote: "Esto es un ejemplo. Los reportes reales se basan en tu vehículo y tu descripción.",
    youSaid: "El dueño describió",
    shopSaid: "El taller dijo",
    quote: "Cotización",
    honest: "Honesto en ambos sentidos",
    honestBody: "Mecánico te dice cuando una cotización parece justa igual que cuando parece alta, y separa \"¿el precio es justo?\" de \"¿esta reparación es necesaria?\".",
    safety: "La seguridad primero",
    safetyBody: "Una revisión de seguridad integrada marca de inmediato cuando no debes manejar, y la IA nunca puede bajarla. Mecánico no es una inspección y nunca promete que un vehículo es seguro.",
    pricing: (n: number) => `Una cuenta gratis incluye ${n} revisiones de Mecánico. Tu garaje, historial y proyectos siguen gratis.`,
  },
};

export default function CheckMarketing({ signedIn, freeChecks }: { signedIn: boolean; freeChecks: number }) {
  const { lang: appLang } = useApp();
  const lang = appLang === "es" ? "es" : "en";
  const t = M[lang];
  const icons = [Car, MessageSquareText, FileCheck2];

  return (
    <div className="px-4 sm:px-6 py-8 sm:py-12">
      <div className="max-w-4xl mx-auto space-y-12">
        <section className="bg-brand rounded-[28px] px-6 sm:px-12 py-10 sm:py-14 text-[#ffffff] space-y-5">
          <p className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: "#d6ddff" }}><Stethoscope size={18} /> {t.eyebrow}</p>
          <h1 className="text-3xl sm:text-[44px] font-bold leading-[1.1]" style={{ letterSpacing: "-0.03em" }}>{t.h1}</h1>
          <p className="text-lg leading-relaxed max-w-2xl" style={{ color: "#d6ddff" }}>{t.lead}</p>
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            {signedIn ? (
              <Link href="/dashboard" className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-7 text-base font-semibold" style={{ background: "#ffffff", color: "#1a33b8" }}>
                {t.openGarage} <ArrowRight size={18} />
              </Link>
            ) : (
              <>
                <Link href="/register" className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-7 text-base font-semibold" style={{ background: "#ffffff", color: "#1a33b8" }}>
                  {t.ctaFree(freeChecks)} <ArrowRight size={18} />
                </Link>
                <Link href="/login?next=/dashboard" className="h-12 inline-flex items-center justify-center rounded-full px-7 text-base font-semibold border" style={{ borderColor: "rgba(255,255,255,0.4)" }}>
                  {t.signIn}
                </Link>
              </>
            )}
          </div>
          {signedIn && <p className="text-sm" style={{ color: "#b9c5ff" }}>{t.openHint}</p>}
        </section>

        <section className="space-y-5">
          <h2 className="text-2xl font-bold text-white">{t.how}</h2>
          <ol className="grid md:grid-cols-3 gap-4">
            {t.steps.map((s, i) => {
              const Icon = icons[i];
              return (
                <li key={s.t} className={`${card} p-5 space-y-2`}>
                  <span className="w-10 h-10 rounded-xl bg-amber-900 text-amber-500 flex items-center justify-center"><Icon size={20} /></span>
                  <h3 className="text-lg font-semibold text-white">{i + 1}. {s.t}</h3>
                  <p className="text-[15px] text-gray-500 leading-relaxed">{s.d}</p>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold text-white">{t.sample}</h2>
            <p className="text-sm text-gray-500">{t.sampleNote}</p>
          </div>
          <div className={`${card} p-4 space-y-1 text-[15px]`}>
            <p className="font-semibold text-white">{SAMPLE_VEHICLE}</p>
            <p className="text-gray-300"><span className="text-gray-500">{t.youSaid}: </span>{SAMPLE_INTAKE.description}</p>
            <p className="text-gray-300"><span className="text-gray-500">{t.shopSaid}: </span>{SAMPLE_INTAKE.shopSaid}</p>
            <p className="text-gray-300"><span className="text-gray-500">{t.quote}: </span>${SAMPLE_INTAKE.quote.toLocaleString("en-US")}</p>
          </div>
          <ReportView report={SAMPLE_REPORT} quote={SAMPLE_INTAKE.quote} lang="en" />
        </section>

        <section className="grid md:grid-cols-2 gap-4">
          <div className={`${card} p-5 space-y-1.5`}><h3 className="text-lg font-semibold text-white">{t.honest}</h3><p className="text-[15px] text-gray-500 leading-relaxed">{t.honestBody}</p></div>
          <div className={`${card} p-5 space-y-1.5`}><h3 className="text-lg font-semibold text-white">{t.safety}</h3><p className="text-[15px] text-gray-500 leading-relaxed">{t.safetyBody}</p></div>
        </section>

        <section className="text-center space-y-4 pb-4">
          <p className="text-[15px] text-gray-400">{t.pricing(freeChecks)}</p>
          {!signedIn && (
            <Link href="/register" className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-7 text-base font-semibold bg-amber-500 text-on-accent hover:bg-amber-600">
              {t.ctaFree(freeChecks)} <ArrowRight size={18} />
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
