"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Stethoscope, Receipt, Loader2, Search, ChevronRight, Ticket, Lock } from "lucide-react";
import { useApp } from "@/app/providers/AppProviders";
import { SafetyBanner, card } from "@/app/components/mechanic/ReportView";
import { screenSafety } from "@/lib/mechanic-safety";
import { LIMITS, SYMPTOM_CHIPS, TIMING_CHIPS, type SafetyLevel } from "@/lib/mechanic-report";

export type CaseRow = {
  id: string; title: string; kind: string; status: string; decision: string; safetyLevel: SafetyLevel | null;
  updatedAt: string; reportStatus: string | null; version: number | null;
};
type Credits = { balance: number; used: number; pending: number };

const W = {
  en: {
    title: "Mechanic",
    lead: "Describe what your vehicle is doing, or a repair quote you got. Mechanic explains the likely causes, what it should cost, and whether it's a job you could do yourself.",
    checksLeft: (n: number) => `${n} check${n === 1 ? "" : "s"} left`,
    noChecks: "No checks left",
    checkProblem: "Check a problem",
    reviewQuote: "Review a shop quote",
    whatKind: "What are you noticing?",
    chips: { noise: "Noise", warning_light: "Warning light", leak: "Leak", smell: "Smell", vibration: "Vibration", wont_start: "Won't start", performance: "Runs poorly", other: "Other" } as Record<string, string>,
    describe: "Describe what's happening",
    describePh: "In your own words: what you hear, see, smell or feel, and since when.",
    when: "When does it happen?",
    timing: { starting: "Starting", idling: "Idling", accelerating: "Accelerating", braking: "Braking", turning: "Turning", highway: "Highway speed", cold: "When cold", always: "All the time", not_sure: "Not sure" } as Record<string, string>,
    more: "More details (optional)",
    codes: "Trouble codes from a scan",
    codesPh: "e.g. P0301, P0420",
    mileage: "Current mileage",
    shopSaid: "What did the shop say needs fixing?",
    shopSaidPh: "e.g. \"Replace catalytic converter and tune-up\"",
    quote: "Quoted total",
    shopToo: "Already have a shop diagnosis or quote?",
    submit: "Analyze my problem",
    submitQuote: "Review this quote",
    usesCheck: "Usually ready in 15–30 seconds · uses 1 check",
    starting: "Starting…",
    vague: "Can you add a little more? A few words about what you notice and when it happens makes the result much better.",
    anyway: "Analyze anyway",
    noCredits: "You've used your free checks. More checks are coming soon with GarageMeet Plus. Your description was saved as a case, so you won't lose it.",
    openCase: "Open the saved case",
    readOnly: "You can view this vehicle's repair checks. Only the owner or someone with full access can start a new one.",
    open: "Open cases",
    past: "Past cases",
    none: "No repair checks yet.",
    status: { open: "Open", resolved: "Resolved", closed: "Closed" } as Record<string, string>,
    running: "Analyzing…",
    failed: "Check failed",
    error: "Something went wrong. Please try again.",
    unsupported: "Mechanic AI currently covers cars and trucks. You can still keep repair notes for this asset in Jobs and Service.",
  },
  es: {
    title: "Mecánico",
    lead: "Describe lo que hace tu vehículo o una cotización que te dieron. Mecánico explica las causas probables, cuánto debería costar y si es algo que podrías hacer tú.",
    checksLeft: (n: number) => `Te quedan ${n} revisi${n === 1 ? "ón" : "ones"}`,
    noChecks: "Sin revisiones disponibles",
    checkProblem: "Revisar un problema",
    reviewQuote: "Revisar una cotización",
    whatKind: "¿Qué estás notando?",
    chips: { noise: "Ruido", warning_light: "Luz de advertencia", leak: "Fuga", smell: "Olor", vibration: "Vibración", wont_start: "No arranca", performance: "Anda mal", other: "Otro" } as Record<string, string>,
    describe: "Describe lo que pasa",
    describePh: "Con tus palabras: qué oyes, ves, hueles o sientes, y desde cuándo.",
    when: "¿Cuándo pasa?",
    timing: { starting: "Al arrancar", idling: "En ralentí", accelerating: "Al acelerar", braking: "Al frenar", turning: "Al girar", highway: "En autopista", cold: "En frío", always: "Siempre", not_sure: "No sé" } as Record<string, string>,
    more: "Más detalles (opcional)",
    codes: "Códigos de falla de un escáner",
    codesPh: "ej. P0301, P0420",
    mileage: "Millaje actual",
    shopSaid: "¿Qué dijo el taller que hay que arreglar?",
    shopSaidPh: "ej. \"Cambiar catalizador y afinación\"",
    quote: "Total cotizado",
    shopToo: "¿Ya tienes un diagnóstico o cotización?",
    submit: "Analizar mi problema",
    submitQuote: "Revisar esta cotización",
    usesCheck: "Normalmente listo en 15–30 segundos · usa 1 revisión",
    starting: "Iniciando…",
    vague: "¿Puedes agregar un poco más? Unas palabras sobre lo que notas y cuándo pasa mejoran mucho el resultado.",
    anyway: "Analizar de todos modos",
    noCredits: "Ya usaste tus revisiones gratis. Pronto habrá más revisiones con GarageMeet Plus. Tu descripción se guardó como caso, así que no la pierdes.",
    openCase: "Abrir el caso guardado",
    readOnly: "Puedes ver las revisiones de este vehículo. Solo el dueño o alguien con acceso completo puede iniciar una nueva.",
    open: "Casos abiertos",
    past: "Casos anteriores",
    none: "Aún no hay revisiones.",
    status: { open: "Abierto", resolved: "Resuelto", closed: "Cerrado" } as Record<string, string>,
    running: "Analizando…",
    failed: "La revisión falló",
    error: "Algo salió mal. Intenta otra vez.",
    unsupported: "La IA de Mecánico por ahora cubre autos y camionetas. Puedes llevar notas de reparación de este equipo en Trabajos y Servicio.",
  },
};

const inputCls = "w-full bg-gray-900 border border-gray-700 rounded-xl px-3.5 py-3 text-[15px] text-white placeholder:text-gray-600 focus:outline-none focus:border-amber-500";
const chipCls = (on: boolean) => `h-10 px-3.5 rounded-full border text-sm font-medium transition-colors ${on ? "border-amber-500 bg-amber-900 text-amber-400" : "border-gray-700 text-gray-400 hover:border-gray-600"}`;

function newKey() {
  return (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, "");
}

export default function MechanicWorkspace({
  carId, vehicleLabel, mileage, canManage, supported, initialCredits, cases, initialDescription = "",
}: {
  carId: string; vehicleLabel: string; mileage: number | null; canManage: boolean; supported: boolean;
  initialCredits: Credits; cases: CaseRow[]; initialDescription?: string;
}) {
  const { lang: appLang } = useApp();
  const lang = appLang === "es" ? "es" : "en";
  const t = W[lang];
  const router = useRouter();

  const [mode, setMode] = useState<"symptom" | "quote">("symptom");
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [timing, setTiming] = useState<string[]>([]);
  const [description, setDescription] = useState(initialDescription);
  const [codes, setCodes] = useState("");
  const [miles, setMiles] = useState(mileage ? String(mileage) : "");
  const [shopOpen, setShopOpen] = useState(false);
  const [shopSaid, setShopSaid] = useState("");
  const [quote, setQuote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [vague, setVague] = useState(false);
  const [savedCaseId, setSavedCaseId] = useState<string | null>(null);
  const [credits, setCredits] = useState(initialCredits);
  const [key] = useState(newKey);

  const showShop = mode === "quote" || shopOpen;
  // Free, instant safety guidance while typing (same rules the server applies).
  const screen = useMemo(() => screenSafety(description, showShop ? shopSaid : "", codes), [description, shopSaid, codes, showShop]);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit(force = false) {
    if (busy) return;
    setBusy(true); setError(""); setVague(false); setSavedCaseId(null);
    try {
      const res = await fetch(`/api/cars/${carId}/repair-cases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: mode, description, symptoms, timing, codes, mileage: miles,
          shopSaid: showShop ? shopSaid : "", quote: showShop ? quote : "",
          lang, analyze: true, force, idempotencyKey: key,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 422 && data.error === "too_vague") { setVague(true); return; }
      if (data.credits) setCredits(data.credits);
      if (res.status === 402) { setSavedCaseId(data.case?.id ?? null); return; }
      if (!res.ok || !data.case?.id) {
        setError(data.error === "description_required" || data.error === "quote_details_required" ? t.vague : t.error);
        return;
      }
      router.push(`/cars/${carId}/mechanic/${data.case.id}`);
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  const openCases = cases.filter((c) => c.status === "open");
  const pastCases = cases.filter((c) => c.status !== "open");

  return (
    <div className="px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-xl bg-amber-900 text-amber-500 flex items-center justify-center shrink-0"><Stethoscope size={22} /></span>
              <div>
                <h1 className="text-[26px] font-bold text-white leading-tight">{t.title}</h1>
                <p className="text-sm text-gray-500">{vehicleLabel}{mileage ? ` · ${mileage.toLocaleString("en-US")} mi` : ""}</p>
              </div>
            </div>
            <p className="text-[15px] text-gray-500 leading-relaxed">{t.lead}</p>
          </div>
          <span className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-sm font-semibold ${credits.balance > 0 ? "bg-amber-900 text-amber-400" : "bg-gray-800 text-gray-400"}`}>
            <Ticket size={15} /> {credits.balance > 0 ? t.checksLeft(credits.balance) : t.noChecks}
          </span>
        </header>

        {!supported && <p className={`${card} p-4 text-[15px] text-gray-400`}>{t.unsupported}</p>}
        {!canManage && <p className={`${card} p-4 text-[15px] text-gray-400 flex gap-2`}><Lock size={16} className="mt-0.5 shrink-0" /> {t.readOnly}</p>}

        {canManage && supported && (
          <form onSubmit={(e) => { e.preventDefault(); submit(); }} className={`${card} p-4 sm:p-6 space-y-5`}>
            <div className="flex gap-2" role="tablist">
              {(["symptom", "quote"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                  className={`flex-1 h-11 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 ${mode === m ? "border-amber-500 bg-amber-900 text-amber-400" : "border-gray-700 text-gray-400"}`}>
                  {m === "symptom" ? <><Stethoscope size={16} /> {t.checkProblem}</> : <><Receipt size={16} /> {t.reviewQuote}</>}
                </button>
              ))}
            </div>

            {mode === "quote" && (
              <div className="grid sm:grid-cols-[1fr_170px] gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="m-shop" className="block text-sm font-semibold text-gray-300">{t.shopSaid}</label>
                  <input id="m-shop" value={shopSaid} onChange={(e) => setShopSaid(e.target.value)} maxLength={LIMITS.shopSaid} placeholder={t.shopSaidPh} className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="m-quote" className="block text-sm font-semibold text-gray-300">{t.quote}</label>
                  <div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                    <input id="m-quote" inputMode="decimal" value={quote} onChange={(e) => setQuote(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="0" className={`${inputCls} pl-7 tabular`} /></div>
                </div>
              </div>
            )}

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-gray-300 mb-2">{t.whatKind}</legend>
              <div className="flex flex-wrap gap-2">
                {SYMPTOM_CHIPS.map((c) => <button key={c} type="button" aria-pressed={symptoms.includes(c)} onClick={() => toggle(symptoms, setSymptoms, c)} className={chipCls(symptoms.includes(c))}>{t.chips[c]}</button>)}
              </div>
            </fieldset>

            <div className="space-y-2">
              <label htmlFor="m-desc" className="block text-sm font-semibold text-gray-300">{t.describe}</label>
              <textarea id="m-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={LIMITS.description} rows={4}
                placeholder={t.describePh} className={`${inputCls} resize-y min-h-[110px]`} />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-gray-300 mb-2">{t.when}</legend>
              <div className="flex flex-wrap gap-2">
                {TIMING_CHIPS.map((c) => <button key={c} type="button" aria-pressed={timing.includes(c)} onClick={() => toggle(timing, setTiming, c)} className={chipCls(timing.includes(c))}>{t.timing[c]}</button>)}
              </div>
            </fieldset>

            <details className="group">
              <summary className="cursor-pointer text-sm font-semibold text-amber-500 select-none">{t.more}</summary>
              <div className="grid sm:grid-cols-2 gap-3 pt-3">
                <div className="space-y-1.5">
                  <label htmlFor="m-codes" className="block text-xs font-medium text-gray-500">{t.codes}</label>
                  <input id="m-codes" value={codes} onChange={(e) => setCodes(e.target.value)} maxLength={LIMITS.codes} placeholder={t.codesPh} className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="m-miles" className="block text-xs font-medium text-gray-500">{t.mileage}</label>
                  <input id="m-miles" inputMode="numeric" value={miles} onChange={(e) => setMiles(e.target.value.replace(/[^0-9]/g, ""))} className={`${inputCls} tabular`} />
                </div>
              </div>
            </details>

            {mode === "symptom" && (
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-sm text-gray-400">
                  <input type="checkbox" checked={shopOpen} onChange={(e) => setShopOpen(e.target.checked)} className="w-4 h-4" /> {t.shopToo}
                </label>
                {shopOpen && (
                  <div className="grid sm:grid-cols-[1fr_170px] gap-3">
                    <input aria-label={t.shopSaid} value={shopSaid} onChange={(e) => setShopSaid(e.target.value)} maxLength={LIMITS.shopSaid} placeholder={t.shopSaidPh} className={inputCls} />
                    <div className="relative"><span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                      <input aria-label={t.quote} inputMode="decimal" value={quote} onChange={(e) => setQuote(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="0" className={`${inputCls} pl-7 tabular`} /></div>
                  </div>
                )}
              </div>
            )}

            {screen.level && screen.message && <SafetyBanner level={screen.level} message={screen.message[lang]} lang={lang} fromRules />}

            {vague && (
              <div className="rounded-xl bg-gray-800 px-4 py-3 space-y-2">
                <p className="text-sm text-gray-300">{t.vague}</p>
                <button type="button" onClick={() => submit(true)} className="text-sm font-semibold text-amber-500">{t.anyway}</button>
              </div>
            )}
            {savedCaseId !== null && (
              <div role="alert" className="rounded-xl bg-gray-800 px-4 py-3 space-y-2">
                <p className="text-sm text-gray-300">{t.noCredits}</p>
                {savedCaseId && <Link href={`/cars/${carId}/mechanic/${savedCaseId}`} className="text-sm font-semibold text-amber-500">{t.openCase} →</Link>}
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-400 bg-red-900 rounded-xl px-3.5 py-2.5">{error}</p>}

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={busy}
                className="h-12 inline-flex items-center justify-center gap-2 rounded-full px-7 text-base font-semibold bg-amber-500 text-on-accent hover:bg-amber-600 disabled:opacity-70">
                {busy ? <><Loader2 size={18} className="animate-spin" /> {t.starting}</> : <><Search size={18} /> {mode === "quote" ? t.submitQuote : t.submit}</>}
              </button>
              <span className="text-xs text-gray-500">{t.usesCheck}</span>
            </div>
          </form>
        )}

        <CaseList title={t.open} rows={openCases} carId={carId} t={t} empty={t.none} />
        {pastCases.length > 0 && <CaseList title={t.past} rows={pastCases} carId={carId} t={t} />}
      </div>
    </div>
  );
}

function CaseList({ title, rows, carId, t, empty }: { title: string; rows: CaseRow[]; carId: string; t: (typeof W)["en"]; empty?: string }) {
  if (!rows.length && !empty) return null;
  const dot: Record<string, string> = { stop: "bg-red-500", caution: "bg-[#f59e0b]", none: "bg-emerald-500", unknown: "bg-gray-500" };
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 px-1">{title}</h2>
      {!rows.length ? <p className="text-sm text-gray-500 px-1">{empty}</p> : (
        <ul className={`${card} divide-y divide-gray-800 overflow-hidden`}>
          {rows.map((c) => (
            <li key={c.id}>
              <Link href={`/cars/${carId}/mechanic/${c.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-800/50">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c.safetyLevel ? dot[c.safetyLevel] : "bg-gray-700"}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-white truncate">{c.title}</span>
                  <span className="block text-xs text-gray-500">
                    {c.reportStatus === "queued" || c.reportStatus === "running" ? t.running : c.reportStatus === "failed" ? t.failed : t.status[c.status] ?? c.status}
                    {" · "}{new Date(c.updatedAt).toLocaleDateString()}
                  </span>
                </span>
                <ChevronRight size={18} className="text-gray-600 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
