"use client";

import { useState } from "react";
import {
  AlertTriangle, OctagonAlert, ShieldCheck, HelpCircle, Wrench, Clock, Copy, Check, ShieldAlert,
  MessageSquareQuote, Receipt, CircleHelp, ArrowRight,
} from "lucide-react";
import {
  DEFAULT_LABOR_RATE, compareQuote, diyRange, finalVerdict, fmtUSD, shopRange,
  type MechanicReport, type SafetyLevel, type SymptomCause, type Verdict, type Justification, type FollowUpAnswer,
} from "@/lib/mechanic-report";

type Lang = "en" | "es";

export const RT = {
  en: {
    safety: { stop: "Stop driving", caution: "Drive gently to a shop soon", none: "No immediate danger identified", unknown: "Not enough information to judge safety" } as Record<SafetyLevel, string>,
    safetyRules: "Safety screen",
    summary: "What's likely going on",
    causes: "Likely causes",
    likely: { high: "Most likely", medium: "Possible", low: "Less likely" },
    howToConfirm: "How to check",
    diyParts: "Parts if you do it",
    shopPrice: "Typical shop price",
    difficulty: "Do-it-yourself difficulty",
    diff: ["", "Anyone can do it", "Easy with basic tools", "Moderate", "Hard", "Leave it to a pro"],
    time: "Time",
    tools: "Tools",
    safetyCritical: "Safety-critical: have a qualified mechanic inspect it, or get experienced help.",
    laborRate: "Shop labor rate",
    perHour: "/hr",
    laborHint: "Shops charge roughly $110–$170 an hour. Change this to match your area; it doesn't use a check.",
    quoteCheck: "Your quote",
    price: "Price",
    justified: "Is the repair justified?",
    verdicts: { reasonable: "Looks fair", high: "On the high side", very_high: "Much higher than typical", low: "Lower than typical", unclear: "Ask more questions" } as Record<Verdict, string>,
    justification: {
      supported: "The diagnosis fits your symptoms",
      insufficient_evidence: "Possible, but ask for proof before approving",
      does_not_fit: "The diagnosis doesn't match your symptoms",
    } as Record<Justification, string>,
    quoteVs: (q: string, lo: string, hi: string, job: string) => `You were quoted ${q}. A typical shop price for ${job} is about ${lo}–${hi}.`,
    askShop: "Questions to ask the shop",
    moreInfo: "These details would narrow it down",
    answerPh: "Your answer (or \"not sure\")",
    recheck: "Check again with my answers",
    recheckCost: "Uses 1 check. Your current report is kept.",
    tellMechanic: "What to tell your mechanic",
    copy: "Copy",
    copied: "Copied",
    disclaimer: "AI estimate from your description only. It is not an inspection and can't confirm your vehicle is safe. Confirm the cause before buying parts or approving a repair. Prices are US averages and vary by area, shop and parts.",
    answered: "Your answers",
  },
  es: {
    safety: { stop: "Deja de manejar", caution: "Maneja con cuidado a un taller pronto", none: "No se identificó un peligro inmediato", unknown: "No hay suficiente información para evaluar la seguridad" } as Record<SafetyLevel, string>,
    safetyRules: "Revisión de seguridad",
    summary: "Lo que probablemente pasa",
    causes: "Causas probables",
    likely: { high: "Más probable", medium: "Posible", low: "Menos probable" },
    howToConfirm: "Cómo comprobarlo",
    diyParts: "Piezas si lo haces tú",
    shopPrice: "Precio típico en taller",
    difficulty: "Dificultad para hacerlo tú",
    diff: ["", "Cualquiera puede", "Fácil con herramientas básicas", "Moderado", "Difícil", "Mejor un profesional"],
    time: "Tiempo",
    tools: "Herramientas",
    safetyCritical: "Crítico para la seguridad: que lo inspeccione un mecánico calificado o busca ayuda con experiencia.",
    laborRate: "Tarifa de mano de obra",
    perHour: "/h",
    laborHint: "Los talleres cobran aprox. $110–$170 por hora. Cámbialo según tu zona; no usa una revisión.",
    quoteCheck: "Tu cotización",
    price: "Precio",
    justified: "¿Se justifica la reparación?",
    verdicts: { reasonable: "Parece justa", high: "Algo alta", very_high: "Mucho más alta de lo normal", low: "Más baja de lo normal", unclear: "Haz más preguntas" } as Record<Verdict, string>,
    justification: {
      supported: "El diagnóstico coincide con tus síntomas",
      insufficient_evidence: "Posible, pero pide pruebas antes de aprobar",
      does_not_fit: "El diagnóstico no coincide con tus síntomas",
    } as Record<Justification, string>,
    quoteVs: (q: string, lo: string, hi: string, job: string) => `Te cotizaron ${q}. El precio típico en taller para ${job} es de unos ${lo}–${hi}.`,
    askShop: "Preguntas para el taller",
    moreInfo: "Estos detalles ayudarían a precisar",
    answerPh: "Tu respuesta (o \"no sé\")",
    recheck: "Revisar otra vez con mis respuestas",
    recheckCost: "Usa 1 revisión. Tu reporte actual se conserva.",
    tellMechanic: "Qué decirle a tu mecánico",
    copy: "Copiar",
    copied: "Copiado",
    disclaimer: "Estimado por IA solo con tu descripción. No es una inspección y no puede confirmar que tu vehículo sea seguro. Confirma la causa antes de comprar piezas o aprobar una reparación. Los precios son promedios de EE. UU. y varían.",
    answered: "Tus respuestas",
  },
};

export const card = "bg-gray-900 border border-gray-700/70 rounded-2xl shadow-card";

// The theme maps amber-* to the cobalt accent, so warnings use explicit colors.
const SAFETY_STYLE: Record<SafetyLevel, { cls: string; Icon: typeof AlertTriangle }> = {
  stop: { cls: "bg-red-900 border-red-800 text-red-300", Icon: OctagonAlert },
  caution: { cls: "bg-[#fef3c7] border-[#fde68a] text-[#92400e]", Icon: AlertTriangle },
  none: { cls: "bg-emerald-900 border-emerald-800 text-emerald-300", Icon: ShieldCheck },
  unknown: { cls: "bg-gray-800 border-gray-700 text-gray-300", Icon: CircleHelp },
};
const VERDICT_STYLE: Record<Verdict, string> = {
  reasonable: "bg-emerald-900 text-emerald-400",
  low: "bg-blue-900 text-blue-400",
  high: "bg-[#fef3c7] text-[#92400e]",
  very_high: "bg-red-900 text-red-400",
  unclear: "bg-gray-800 text-gray-300",
};
const JUST_STYLE: Record<Justification, string> = {
  supported: "text-emerald-400",
  insufficient_evidence: "text-[#b45309]",
  does_not_fit: "text-red-400",
};
const LIKELY_STYLE = { high: "bg-amber-900 text-amber-400", medium: "bg-gray-800 text-gray-300", low: "bg-gray-800 text-gray-500" };

export function SafetyBanner({ level, message, lang, fromRules }: { level: SafetyLevel; message: string; lang: Lang; fromRules?: boolean }) {
  const t = RT[lang];
  const { cls, Icon } = SAFETY_STYLE[level];
  return (
    <div role={level === "stop" ? "alert" : "status"} className={`flex gap-3 items-start border rounded-2xl px-4 py-3.5 ${cls}`}>
      <Icon size={22} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div className="space-y-0.5">
        <p className="text-[15px] font-bold">{t.safety[level]}{fromRules ? <span className="font-medium opacity-80"> · {t.safetyRules}</span> : null}</p>
        {message && <p className="text-[15px] leading-relaxed">{message}</p>}
      </div>
    </div>
  );
}

function DifficultyMeter({ value, label }: { value: number; label: string }) {
  const tone = value <= 2 ? "bg-emerald-500" : value === 3 ? "bg-[#f59e0b]" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => <span key={n} className={`w-5 h-2 rounded-full ${n <= value ? tone : "bg-gray-700"}`} />)}
      </div>
      <span className="text-sm font-semibold text-gray-300">{label}</span>
      <span className="sr-only">{value} / 5</span>
    </div>
  );
}

function CauseCard({ cause: c, rate, lang }: { cause: SymptomCause; rate: number; lang: Lang }) {
  const t = RT[lang];
  const diy = diyRange(c);
  const shop = shopRange(c, rate);
  const range = (lo: number, hi: number) => (lo === hi ? fmtUSD(lo) : `${fmtUSD(lo)}–${fmtUSD(hi)}`);
  return (
    <article className={`${card} p-5 space-y-4`}>
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold text-white">{c.name}</h3>
          <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${LIKELY_STYLE[c.likelihood]}`}>{t.likely[c.likelihood]}</span>
        </div>
        {c.why && <p className="text-[15px] text-gray-400 leading-relaxed">{c.why}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-gray-800/60 px-3.5 py-3">
          <p className="text-xs text-gray-500">{t.diyParts}</p>
          <p className="text-lg font-bold text-emerald-400 tabular">{range(diy.low, diy.high)}</p>
        </div>
        <div className="rounded-xl bg-gray-800/60 px-3.5 py-3">
          <p className="text-xs text-gray-500">{t.shopPrice}</p>
          <p className="text-lg font-bold text-white tabular">{range(shop.low, shop.high)}</p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs text-gray-500">{t.difficulty}</p>
        <DifficultyMeter value={c.diyDifficulty} label={t.diff[c.diyDifficulty]} />
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-500">
          {c.diyTime && <span className="inline-flex items-center gap-1.5"><Clock size={14} /> {t.time}: {c.diyTime}</span>}
          {c.tools.length > 0 && <span className="inline-flex items-center gap-1.5"><Wrench size={14} /> {t.tools}: {c.tools.join(", ")}</span>}
        </div>
        {c.diyNotes && <p className="text-[15px] text-gray-400 leading-relaxed">{c.diyNotes}</p>}
        {c.safetyCritical && <p className="flex gap-2 text-sm font-medium text-red-400"><ShieldAlert size={16} className="shrink-0 mt-0.5" /> {t.safetyCritical}</p>}
      </div>
      {c.howToConfirm && (
        <div className="border-t border-gray-800 pt-3">
          <p className="text-xs font-semibold text-gray-500 mb-1">{t.howToConfirm}</p>
          <p className="text-[15px] text-gray-300 leading-relaxed">{c.howToConfirm}</p>
        </div>
      )}
    </article>
  );
}

export function LaborRateInput({ rate, onChange, lang }: { rate: number; onChange?: (r: number) => void; lang: Lang }) {
  const t = RT[lang];
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-sm text-gray-500">
        {t.laborRate}
        <span className="relative">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 text-sm">$</span>
          <input type="number" min={40} max={400} step={5} value={rate} disabled={!onChange}
            onChange={(e) => onChange?.(Number(e.target.value))}
            className="w-24 bg-gray-900 border border-gray-700 rounded-lg pl-6 pr-2 py-1.5 text-sm text-white tabular" />
        </span>
        {t.perHour}
      </label>
      <p className="text-xs text-gray-600">{t.laborHint}</p>
    </div>
  );
}

export default function ReportView({
  report, quote, lang, rate = DEFAULT_LABOR_RATE, onRateChange, onRecheck, recheckBusy, answered = [],
}: {
  report: MechanicReport;
  quote: number | null;
  lang: Lang;
  rate?: number;
  onRateChange?: (r: number) => void;
  /** When set, follow-up questions get answer boxes and a re-check button. */
  onRecheck?: (answers: FollowUpAnswer[]) => void;
  recheckBusy?: boolean;
  answered?: FollowUpAnswer[];
}) {
  const t = RT[lang];
  const [copied, setCopied] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const qc = report.quoteCheck;
  const covered = qc ? qc.matchedCauses.map((i) => report.causes[i]).filter(Boolean) : [];
  const cmp = qc && quote ? compareQuote(quote, covered, rate) : null;
  const verdict = qc ? finalVerdict(qc.verdict, cmp, covered, quote) : null;

  const copy = async () => {
    try { await navigator.clipboard.writeText(report.tellYourMechanic); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch {}
  };
  const filled = report.needsMoreInfo.map((q) => ({ question: q, answer: (answers[q] || "").trim() })).filter((a) => a.answer);

  return (
    <div className="space-y-5">
      <SafetyBanner level={report.safety.level} message={report.safety.message} lang={lang} fromRules={report.safety.source === "rules"} />

      <section className={`${card} p-5 space-y-2`}>
        <h2 className="text-xs font-semibold uppercase tracking-widest text-gray-500">{t.summary}</h2>
        <p className="text-[17px] leading-relaxed text-white">{report.summary}</p>
      </section>

      {qc && verdict && (
        <section className={`${card} p-5 space-y-3`}>
          <h2 className="flex items-center gap-2 text-base font-bold text-white"><Receipt size={18} className="text-amber-500" /> {t.quoteCheck}{quote ? `: ${fmtUSD(quote)}` : ""}</h2>
          <dl className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-gray-800/60 px-3.5 py-3 space-y-1.5">
              <dt className="text-xs text-gray-500">{t.price}</dt>
              <dd><span className={`text-sm font-semibold rounded-full px-3 py-1 ${VERDICT_STYLE[verdict]}`}>{t.verdicts[verdict]}</span></dd>
            </div>
            <div className="rounded-xl bg-gray-800/60 px-3.5 py-3 space-y-1.5">
              <dt className="text-xs text-gray-500">{t.justified}</dt>
              <dd className={`text-sm font-semibold ${JUST_STYLE[qc.justification]}`}>{t.justification[qc.justification]}</dd>
            </div>
          </dl>
          {cmp && quote && <p className="text-[15px] text-gray-300">{t.quoteVs(fmtUSD(quote), fmtUSD(cmp.low), fmtUSD(cmp.high), covered.map((x) => x.name.toLowerCase()).join(" + "))}</p>}
          {qc.explanation && <p className="text-[15px] text-gray-400 leading-relaxed">{qc.explanation}</p>}
          {qc.questionsForShop.length > 0 && (
            <div className="pt-1">
              <h3 className="text-sm font-semibold text-gray-300 mb-1.5">{t.askShop}</h3>
              <ol className="space-y-1.5 list-decimal pl-5 text-[15px] text-gray-400">
                {qc.questionsForShop.map((q) => <li key={q}>{q}</li>)}
              </ol>
            </div>
          )}
        </section>
      )}

      {report.causes.length > 0 && <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold text-white">{t.causes}</h2>
          <LaborRateInput rate={rate} onChange={onRateChange} lang={lang} />
        </div>
        {report.causes.map((c, i) => <CauseCard key={i} cause={c} rate={rate} lang={lang} />)}
      </section>}

      {answered.length > 0 && (
        <section className={`${card} p-5 space-y-2`}>
          <h2 className="text-sm font-semibold text-gray-300">{t.answered}</h2>
          <ul className="space-y-1 text-[15px] text-gray-400">{answered.map((a) => <li key={a.question}><span className="text-gray-500">{a.question}</span> — {a.answer}</li>)}</ul>
        </section>
      )}

      {report.needsMoreInfo.length > 0 && (
        <section className={`${card} p-5 space-y-3`}>
          <h2 className="text-base font-bold text-white">{t.moreInfo}</h2>
          <ul className="space-y-3">
            {report.needsMoreInfo.map((q) => (
              <li key={q} className="space-y-1.5">
                <p className="flex gap-2 text-[15px] text-gray-300"><HelpCircle size={16} className="mt-0.5 shrink-0 text-amber-500" /> {q}</p>
                {onRecheck && (
                  <input value={answers[q] || ""} onChange={(e) => setAnswers((a) => ({ ...a, [q]: e.target.value }))} maxLength={400}
                    placeholder={t.answerPh} aria-label={q}
                    className="w-full bg-gray-900 border border-gray-700 rounded-xl px-3.5 py-2.5 text-[15px] text-white placeholder:text-gray-600" />
                )}
              </li>
            ))}
          </ul>
          {onRecheck && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button type="button" disabled={!filled.length || recheckBusy} onClick={() => onRecheck(filled)}
                className="h-11 inline-flex items-center gap-2 rounded-full px-5 text-sm font-semibold bg-amber-500 text-on-accent hover:bg-amber-600 disabled:opacity-50">
                {t.recheck} <ArrowRight size={16} />
              </button>
              <span className="text-xs text-gray-500">{t.recheckCost}</span>
            </div>
          )}
        </section>
      )}

      {report.tellYourMechanic && (
        <section className={`${card} p-5 space-y-2`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-base font-bold text-white"><MessageSquareQuote size={18} className="text-amber-500" /> {t.tellMechanic}</h2>
            <button type="button" onClick={copy} className="h-9 inline-flex items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-gray-400 hover:text-white hover:bg-gray-800">
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t.copied : t.copy}
            </button>
          </div>
          <p className="text-[15px] text-gray-300 leading-relaxed">{report.tellYourMechanic}</p>
        </section>
      )}

      <p className="text-xs text-gray-600 leading-relaxed">{t.disclaimer}</p>
    </div>
  );
}
