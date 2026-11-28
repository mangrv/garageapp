// Fair-use gate in front of the shared inference server.
// In-memory: GarageMeet runs as a single container. If it ever runs as several copies,
// move the counters to the database.
import type { AIFeature, AIGlobalLimits, AIProfile } from "./ai-config";

export type AIUnavailableReason = "rate_limited" | "busy" | "ai_disabled";

export class AIUnavailableError extends Error {
  reason: AIUnavailableReason;
  retryAfterSec: number;
  feature: AIFeature;
  constructor(reason: AIUnavailableReason, retryAfterSec: number, feature: AIFeature) {
    super(`AI ${reason} for ${feature}`);
    this.name = "AIUnavailableError";
    this.reason = reason;
    this.retryAfterSec = retryAfterSec;
    this.feature = feature;
  }
}

const HOUR = 60 * 60 * 1000;

export class AIGate {
  private hits = new Map<string, number[]>();
  private runningByActor = new Map<string, number>();
  private running = 0;
  private waiting: Array<{ resolve: () => void; timer: ReturnType<typeof setTimeout> }> = [];

  private limits: () => AIGlobalLimits;
  private profile: (f: AIFeature) => AIProfile;
  private now: () => number;

  constructor(limits: () => AIGlobalLimits, profile: (f: AIFeature) => AIProfile, now: () => number = Date.now) {
    this.limits = limits;
    this.profile = profile;
    this.now = now;
  }

  /** Records one request against the hourly limit, or throws rate_limited. */
  checkRate(feature: AIFeature, actor: string) {
    const limit = this.profile(feature).perHour;
    const key = `${feature}|${actor}`;
    const t = this.now();
    const recent = (this.hits.get(key) ?? []).filter((x) => t - x < HOUR);
    if (recent.length >= limit) {
      this.hits.set(key, recent);
      const retry = recent.length ? Math.ceil((recent[0] + HOUR - t) / 1000) : 3600;
      throw new AIUnavailableError("rate_limited", Math.max(1, retry), feature);
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(t);
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (!v.some((x) => t - x < HOUR)) this.hits.delete(k);
  }

  private async acquire(feature: AIFeature) {
    const g = this.limits();
    if (this.running < g.maxConcurrent) { this.running++; return; }
    if (this.waiting.length >= g.maxQueued) throw new AIUnavailableError("busy", 30, feature);
    await new Promise<void>((resolve, reject) => {
      const entry = {
        resolve: () => { clearTimeout(entry.timer); resolve(); },
        timer: setTimeout(() => {
          const i = this.waiting.indexOf(entry);
          if (i >= 0) this.waiting.splice(i, 1);
          reject(new AIUnavailableError("busy", 30, feature));
        }, g.queueWaitMs),
      };
      this.waiting.push(entry);
    });
    // The slot was handed over by release(); `running` already counts it.
  }

  private release() {
    const next = this.waiting.shift();
    if (next) next.resolve();   // hand the slot straight to the next waiter
    else this.running = Math.max(0, this.running - 1);
  }

  /** Runs fn when a slot is free, enforcing hourly and concurrency limits. */
  async run<T>(feature: AIFeature, actor: string, fn: () => Promise<T>): Promise<T> {
    const perUser = this.limits().perUserConcurrent;
    if ((this.runningByActor.get(actor) ?? 0) >= perUser) {
      throw new AIUnavailableError("busy", 10, feature);
    }
    this.checkRate(feature, actor);
    this.runningByActor.set(actor, (this.runningByActor.get(actor) ?? 0) + 1);
    try {
      await this.acquire(feature);
      try {
        return await fn();
      } finally {
        this.release();
      }
    } finally {
      const n = (this.runningByActor.get(actor) ?? 1) - 1;
      if (n <= 0) this.runningByActor.delete(actor); else this.runningByActor.set(actor, n);
    }
  }

  stats() {
    return { running: this.running, waiting: this.waiting.length };
  }
}

const MESSAGES: Record<AIUnavailableReason, (mins: number) => { en: string; es: string }> = {
  rate_limited: (m) => ({
    en: `You've reached the hourly limit for this AI feature. Try again in about ${m} minute${m === 1 ? "" : "s"}.`,
    es: `Llegaste al límite por hora de esta función de IA. Intenta de nuevo en unos ${m} minuto${m === 1 ? "" : "s"}.`,
  }),
  busy: () => ({
    en: "GarageMeet AI is busy right now. Please try again in a minute.",
    es: "La IA de GarageMeet está ocupada ahora. Intenta de nuevo en un minuto.",
  }),
  ai_disabled: () => ({
    en: "AI features are turned off for your account. You can turn them on in Settings.",
    es: "Las funciones de IA están desactivadas en tu cuenta. Puedes activarlas en Ajustes.",
  }),
};

export function aiUnavailableMessage(err: AIUnavailableError, lang: "en" | "es" = "en") {
  return MESSAGES[err.reason](Math.max(1, Math.ceil(err.retryAfterSec / 60)))[lang];
}

/** HTTP status + body for an AIUnavailableError, or null for any other error. */
export function aiUnavailablePayload(err: unknown, lang: "en" | "es" = "en") {
  if (!(err instanceof AIUnavailableError)) return null;
  const status = err.reason === "rate_limited" ? 429 : err.reason === "busy" ? 503 : 403;
  return {
    status,
    retryAfter: err.retryAfterSec,
    body: { error: aiUnavailableMessage(err, lang), code: err.reason, retryAfter: err.retryAfterSec },
  };
}
