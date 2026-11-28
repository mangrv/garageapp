"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Loader2, RefreshCw, CheckCircle2, XCircle, RotateCcw, Ticket } from "lucide-react";
import { useApp } from "@/app/providers/AppProviders";
import ReportView, { SafetyBanner, card } from "@/app/components/mechanic/ReportView";
import { DEFAULT_LABOR_RATE, type FollowUpAnswer, type MechanicIntake, type MechanicReport } from "@/lib/mechanic-report";
import { screenSafety, type ScreenResult } from "@/lib/mechanic-safety";

type Report = {
  id: string; version: number; status: "queued" | "running" | "done" | "failed"; result: MechanicReport | null;
  error: string | null; prescreen: string | null; createdAt: string; finishedAt: string | null; answers: FollowUpAnswer[];
};
type Credits = { balance: number; used: number; pending: number };

const C = {
  en: {
    back: "Mechanic",
    you: "You described",
    shop: "Shop said",
    quote: "Quote",
    codes: "Codes",
    waitTitle: "Looking into your problem",
    wait: ["Usually ready in 15–30 seconds.", "Still working; a busy moment can take up to a minute.", "Taking longer than usual. You can leave this page; the report will be saved here."],
    failed: { timeout: "The check took too long.", busy: "GarageMeet AI was busy.", rate_limited: "You've reached the hourly limit for Mechanic checks.", ai_disabled: "AI features are turned off in your Settings.", invalid_output: "The AI returned an unusable answer.", ai_error: "Something went wrong." } as Record<string, string>,
    notCharged: "This didn't use a check.",
    retry: "Try again",
    offTopic: "Mechanic only covers vehicle problems. Describe what your vehicle is doing and try again. This didn't use a check.",
    version: (v: number) => `Report v${v}`,
    versions: "Earlier reports",
    status: { open: "Open", resolved: "Resolved", closed: "Closed" } as Record<string, string>,
    markResolved: "Problem is fixed",
    close: "Close without repair",
    reopen: "Reopen",
    decision: "Your plan",
    decisions: { undecided: "Not decided", diy: "Fix it myself", shop: "Use a repair shop", second_opinion: "Get a second opinion", monitor: "Keep an eye on it" } as Record<string, string>,
    checksLeft: (n: number) => `${n} check${n === 1 ? "" : "s"} left`,
    noCredits: "You've used your free checks. More checks are coming soon with GarageMeet Plus. Your case and reports stay here.",
    inProgress: "A check is already running for this case.",
    noReport: "No report yet.",
    run: "Analyze (uses 1 check)",
  },
  es: {
    back: "Mecánico",
    you: "Lo que describiste",
    shop: "El taller dijo",
    quote: "Cotización",
    codes: "Códigos",
    waitTitle: "Revisando tu problema",
    wait: ["Normalmente listo en 15–30 segundos.", "Seguimos trabajando; en momentos de mucha demanda puede tardar un minuto.", "Está tardando más de lo normal. Puedes salir; el reporte se guardará aquí."],
    failed: { timeout: "La revisión tardó demasiado.", busy: "La IA de GarageMeet estaba ocupada.", rate_limited: "Llegaste al límite por hora de revisiones.", ai_disabled: "Las funciones de IA están desactivadas en Ajustes.", invalid_output: "La IA dio una respuesta inválida.", ai_error: "Algo salió mal." } as Record<string, string>,
    notCharged: "Esto no usó una revisión.",
    retry: "Intentar de nuevo",
    offTopic: "Mecánico solo cubre problemas de vehículos. Describe lo que hace tu vehículo e intenta otra vez. Esto no usó una revisión.",
    version: (v: number) => `Reporte v${v}`,
    versions: "Reportes anteriores",
    status: { open: "Abierto", resolved: "Resuelto", closed: "Cerrado" } as Record<string, string>,
    markResolved: "Ya se arregló",
    close: "Cerrar sin reparar",
    reopen: "Reabrir",
    decision: "Tu plan",
    decisions: { undecided: "Sin decidir", diy: "Arreglarlo yo", shop: "Ir a un taller", second_opinion: "Pedir otra opinión", monitor: "Vigilarlo" } as Record<string, string>,
    checksLeft: (n: number) => `Te quedan ${n} revisi${n === 1 ? "ón" : "ones"}`,
    noCredits: "Ya usaste tus revisiones gratis. Pronto habrá más revisiones con GarageMeet Plus. Tu caso y reportes siguen aquí.",
    inProgress: "Ya hay una revisión en curso para este caso.",
    noReport: "Aún no hay reporte.",
    run: "Analizar (usa 1 revisión)",
  },
};

function newKey() {
  return (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, "");
}

export default function CaseClient({
  carId, initialCase, initialReports, canManage, initialCredits, initialRate,
}: {
  carId: string; initialCase: any; initialReports: Report[]; canManage: boolean; initialCredits: Credits; initialRate: number | null;
}) {
  const { lang: appLang } = useApp();
  const lang = appLang === "es" ? "es" : "en";
  const t = C[lang];
  const [rc, setRc] = useState(initialCase);
  const [reports, setReports] = useState<Report[]>(initialReports);
  const [selectedId, setSelectedId] = useState<string | null>(initialReports[0]?.id ?? null);
  const [credits, setCredits] = useState(initialCredits);
  const [rate, setRate] = useState(initialRate ?? DEFAULT_LABOR_RATE);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<ScreenResult | null>(() => {
    const i = initialCase.intake as MechanicIntake;
    return screenSafety(i.description, i.shopSaid, i.codes);
  });
  const [elapsed, setElapsed] = useState(0);
  const rateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const intake = rc.intake as MechanicIntake;
  const latest = reports[0];
  const selected = reports.find((r) => r.id === selectedId) ?? latest;
  const pending = latest && (latest.status === "queued" || latest.status === "running");

  // Poll the running report until it finishes (survives refresh: state is in the database).
  useEffect(() => {
    if (!pending || !latest) return;
    const started = new Date(latest.createdAt).getTime();
    let stop = false;
    const tick = async () => {
      setElapsed(Math.round((Date.now() - started) / 1000));
      try {
        const res = await fetch(`/api/repair-cases/${rc.id}/reports/${latest.id}`, { cache: "no-store" });
        const data = await res.json();
        if (stop || !data.report) return;
        setReports((rs) => rs.map((r) => (r.id === data.report.id ? data.report : r)));
        if (data.credits) setCredits(data.credits);
        if (data.report.status === "done") {
          setSelectedId(data.report.id);
          if (data.report.result?.safety?.level) setRc((c: any) => ({ ...c, safetyLevel: data.report.result.safety.level }));
        }
      } catch {}
    };
    const id = setInterval(tick, 2500);
    tick();
    return () => { stop = true; clearInterval(id); };
  }, [pending, latest?.id, rc.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const analyze = useCallback(async (answers: FollowUpAnswer[] = []) => {
    setBusy(true); setNotice("");
    try {
      const res = await fetch(`/api/repair-cases/${rc.id}/analyze`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey: newKey(), answers, lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.credits) setCredits(data.credits);
      if (data.screen) setScreen(data.screen);
      if (res.status === 402) { setNotice(t.noCredits); return; }
      if (res.status === 409) { setNotice(t.inProgress); return; }
      if (!res.ok || !data.report) { setNotice(t.failed.ai_error); return; }
      setReports((rs) => [data.report, ...rs.filter((r) => r.id !== data.report.id)]);
      setSelectedId(data.report.id);
    } finally {
      setBusy(false);
    }
  }, [rc.id, lang, t]);

  async function patch(data: Record<string, string>) {
    const res = await fetch(`/api/repair-cases/${rc.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const out = await res.json().catch(() => ({}));
    if (res.ok && out.case) setRc((c: any) => ({ ...c, ...out.case }));
  }

  function changeRate(v: number) {
    const r = Math.min(400, Math.max(40, Math.round(v) || DEFAULT_LABOR_RATE));
    setRate(r);
    if (rateTimer.current) clearTimeout(rateTimer.current);
    rateTimer.current = setTimeout(() => {
      fetch("/api/me/mechanic", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ laborRate: r }) }).catch(() => {});
    }, 600);
  }

  const waitMsg = elapsed < 30 ? t.wait[0] : elapsed < 60 ? t.wait[1] : t.wait[2];
  const isOpen = rc.status === "open";

  return (
    <div className="px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-3xl mx-auto space-y-5">
        <Link href={`/cars/${carId}/mechanic`} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-300"><ChevronLeft size={16} /> {t.back}</Link>

        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[24px] font-bold text-white leading-tight">{rc.title}</h1>
            <span className="text-xs font-semibold rounded-full px-2.5 py-1 bg-gray-800 text-gray-300">{t.status[rc.status] ?? rc.status}</span>
          </div>
          <div className={`${card} p-4 space-y-1.5 text-[15px]`}>
            {intake.description && <p className="text-gray-300"><span className="text-gray-500">{t.you}: </span>{intake.description}</p>}
            {intake.shopSaid && <p className="text-gray-300"><span className="text-gray-500">{t.shop}: </span>{intake.shopSaid}</p>}
            {intake.quote ? <p className="text-gray-300"><span className="text-gray-500">{t.quote}: </span>${intake.quote.toLocaleString("en-US")}</p> : null}
            {intake.codes && <p className="text-gray-300"><span className="text-gray-500">{t.codes}: </span>{intake.codes}</p>}
          </div>
        </header>

        {screen?.level && screen.message && pending && <SafetyBanner level={screen.level} message={screen.message[lang]} lang={lang} fromRules />}

        {pending && (
          <section className={`${card} p-6 flex items-start gap-4`} aria-live="polite">
            <Loader2 size={24} className="animate-spin text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-semibold text-white">{t.waitTitle}</p>
              <p className="text-sm text-gray-500">{waitMsg}</p>
            </div>
          </section>
        )}

        {latest?.status === "failed" && (
          <section role="alert" className={`${card} p-5 space-y-2`}>
            <p className="text-[15px] text-gray-300">{t.failed[latest.error ?? "ai_error"] ?? t.failed.ai_error} {t.notCharged}</p>
            {canManage && isOpen && (
              <button type="button" disabled={busy} onClick={() => analyze(latest.answers)} className="h-10 inline-flex items-center gap-2 rounded-full px-4 text-sm font-semibold bg-amber-500 text-on-accent disabled:opacity-60">
                <RefreshCw size={15} /> {t.retry}
              </button>
            )}
          </section>
        )}

        {!latest && canManage && isOpen && (
          <section className={`${card} p-5 space-y-3`}>
            <p className="text-[15px] text-gray-400">{t.noReport}</p>
            <button type="button" disabled={busy} onClick={() => analyze()} className="h-11 inline-flex items-center gap-2 rounded-full px-5 text-sm font-semibold bg-amber-500 text-on-accent disabled:opacity-60">{t.run}</button>
          </section>
        )}

        {notice && <p role="alert" className="text-sm text-gray-300 bg-gray-800 rounded-xl px-4 py-3">{notice}</p>}

        {selected?.status === "done" && selected.result && (
          selected.result.offTopic ? <p className={`${card} p-5 text-[15px] text-gray-400`}>{t.offTopic}</p> : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-widest text-gray-500">{t.version(selected.version)} · {new Date(selected.finishedAt ?? selected.createdAt).toLocaleString()}</span>
                {canManage && <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500"><Ticket size={13} /> {t.checksLeft(credits.balance)}</span>}
              </div>
              <ReportView
                key={selected.id}
                report={selected.result}
                quote={intake.quote}
                lang={lang}
                rate={rate}
                onRateChange={changeRate}
                answered={selected.answers}
                onRecheck={canManage && isOpen && selected.id === latest?.id && !pending ? (answers) => analyze([...selected.answers, ...answers]) : undefined}
                recheckBusy={busy || !!pending}
              />
            </div>
          )
        )}

        {reports.filter((r) => r.status === "done").length > 1 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500 px-1">{t.versions}</h2>
            <div className="flex flex-wrap gap-2">
              {reports.filter((r) => r.status === "done").map((r) => (
                <button key={r.id} type="button" onClick={() => setSelectedId(r.id)} aria-pressed={selected?.id === r.id}
                  className={`h-9 px-3.5 rounded-full border text-sm ${selected?.id === r.id ? "border-amber-500 text-amber-400" : "border-gray-700 text-gray-400"}`}>
                  {t.version(r.version)}
                </button>
              ))}
            </div>
          </section>
        )}

        {canManage && (
          <section className={`${card} p-5 space-y-4`}>
            <div className="space-y-2">
              <label htmlFor="c-decision" className="block text-sm font-semibold text-gray-300">{t.decision}</label>
              <select id="c-decision" value={rc.decision} onChange={(e) => patch({ decision: e.target.value })}
                className="w-full sm:w-auto bg-gray-900 border border-gray-700 rounded-xl px-3.5 py-2.5 text-[15px] text-white">
                {Object.entries(t.decisions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              {isOpen ? (
                <>
                  <button type="button" onClick={() => patch({ status: "resolved" })} className="h-10 inline-flex items-center gap-2 rounded-full px-4 text-sm font-semibold border border-gray-700 text-gray-300 hover:border-gray-600"><CheckCircle2 size={16} /> {t.markResolved}</button>
                  <button type="button" onClick={() => patch({ status: "closed" })} className="h-10 inline-flex items-center gap-2 rounded-full px-4 text-sm font-semibold border border-gray-700 text-gray-400 hover:border-gray-600"><XCircle size={16} /> {t.close}</button>
                </>
              ) : (
                <button type="button" onClick={() => patch({ status: "open" })} className="h-10 inline-flex items-center gap-2 rounded-full px-4 text-sm font-semibold border border-gray-700 text-gray-300"><RotateCcw size={16} /> {t.reopen}</button>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
