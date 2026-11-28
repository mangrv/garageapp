// Central GarageMeet AI configuration: one endpoint/model for every feature, plus per-feature
// generation settings and fair-use limits. A model upgrade is an env change (GARAGEMEET_AI_MODEL,
// OLLAMA_OPENAI_BASE_URL); limits can be tuned without a rebuild through GARAGEMEET_AI_LIMITS (JSON).
//
// These limits protect the shared inference server. They are NOT commercial entitlements
// (Mechanic checks/credits are tracked separately and never bypass these limits).

export type AIFeature =
  | "assistant"     // garage assistant chat
  | "jobGenerate"   // AI project/job builder
  | "forecast"      // maintenance forecast
  | "schedule"      // maintenance schedule generation
  | "specs"         // vehicle specs lookup
  | "blurb"         // vehicle history blurb (also generated once for public car pages)
  | "translate"     // UI/content translation (cached)
  | "receiptScan"   // receipt image reading
  | "mechanic";     // Mechanic repair check (also limited by the Mechanic credit ledger)

export type AIProfile = {
  maxTokens: number;
  temperature: number;
  /** Qwen "thinking": slower, better reasoning. Off maps to reasoning_effort "none". */
  think: boolean;
  /** Hard limit for one model call. Must stay under Cloudflare's 100 s proxy timeout. */
  timeoutMs: number;
  /** Requests per user (or per anonymous visitor) per rolling hour. */
  perHour: number;
};

export type AIGlobalLimits = {
  /** Model calls running at once from this app (the GPU serves other apps too). */
  maxConcurrent: number;
  /** Calls allowed to wait for a free slot; more than this get "busy". */
  maxQueued: number;
  /** Longest a call waits for a slot before giving up with "busy". */
  queueWaitMs: number;
  /** Model calls one user may have running at the same time, across features. */
  perUserConcurrent: number;
};

// Long structured outputs (forecast, schedule, specs, job plans) run with thinking off: with it on,
// the real forecast prompt exceeded the 85 s limit in testing (2026-11-28).
export const DEFAULT_PROFILES: Record<AIFeature, AIProfile> = {
  assistant:   { maxTokens: 8192, temperature: 0.3, think: true,  timeoutMs: 85_000, perHour: 40 },
  jobGenerate: { maxTokens: 6144, temperature: 0.2, think: false, timeoutMs: 85_000, perHour: 10 },
  forecast:    { maxTokens: 6144, temperature: 0.1, think: false, timeoutMs: 85_000, perHour: 6 },
  schedule:    { maxTokens: 6144, temperature: 0.1, think: false, timeoutMs: 85_000, perHour: 6 },
  specs:       { maxTokens: 4096, temperature: 0.1, think: false, timeoutMs: 85_000, perHour: 10 },
  blurb:       { maxTokens: 2048, temperature: 0.2, think: false, timeoutMs: 85_000, perHour: 10 },
  translate:   { maxTokens: 2048, temperature: 0.1, think: false, timeoutMs: 60_000, perHour: 60 },
  receiptScan: { maxTokens: 4096, temperature: 0,   think: true,  timeoutMs: 85_000, perHour: 20 },
  mechanic:    { maxTokens: 4000, temperature: 0.2, think: false, timeoutMs: 85_000, perHour: 20 },
};

export const DEFAULT_GLOBAL: AIGlobalLimits = {
  maxConcurrent: 2,
  maxQueued: 6,
  queueWaitMs: 30_000,
  perUserConcurrent: 2,
};

/** Hard ceiling so a bad override can't exceed Cloudflare's 100 s cutoff. */
export const MAX_TIMEOUT_MS = 90_000;

type Overrides = {
  global?: Partial<AIGlobalLimits>;
  features?: Partial<Record<AIFeature, Partial<AIProfile>>>;
};

function parseOverrides(raw: string | undefined): Overrides {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    console.error("GARAGEMEET_AI_LIMITS is not valid JSON; using defaults");
    return {};
  }
}

const posNum = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback);

export function resolveAIConfig(env: Record<string, string | undefined> = process.env) {
  const o = parseOverrides(env.GARAGEMEET_AI_LIMITS);
  const g = o.global ?? {};
  const global: AIGlobalLimits = {
    maxConcurrent: Math.max(1, Math.floor(posNum(g.maxConcurrent, DEFAULT_GLOBAL.maxConcurrent))),
    maxQueued: Math.floor(posNum(g.maxQueued, DEFAULT_GLOBAL.maxQueued)),
    queueWaitMs: posNum(g.queueWaitMs, DEFAULT_GLOBAL.queueWaitMs),
    perUserConcurrent: Math.max(1, Math.floor(posNum(g.perUserConcurrent, DEFAULT_GLOBAL.perUserConcurrent))),
  };
  const profiles = {} as Record<AIFeature, AIProfile>;
  for (const f of Object.keys(DEFAULT_PROFILES) as AIFeature[]) {
    const d = DEFAULT_PROFILES[f];
    const p = o.features?.[f] ?? {};
    profiles[f] = {
      maxTokens: Math.max(64, Math.floor(posNum(p.maxTokens, d.maxTokens))),
      temperature: posNum(p.temperature, d.temperature),
      think: typeof p.think === "boolean" ? p.think : d.think,
      timeoutMs: Math.min(MAX_TIMEOUT_MS, Math.max(1_000, posNum(p.timeoutMs, d.timeoutMs))),
      perHour: Math.floor(posNum(p.perHour, d.perHour)),
    };
  }

  const provider = (env.GARAGEMEET_AI_PROVIDER || "ollama").toLowerCase();
  const model = (env.GARAGEMEET_AI_MODEL || "qwen3.8:27b").replace(/^ollama:/, "");
  const baseUrl = provider === "ollama"
    ? env.OLLAMA_OPENAI_BASE_URL || "http://192.168.1.199:11434/v1"
    : "https://api.openai.com/v1";
  const apiKey = provider === "ollama" ? env.OLLAMA_API_KEY || "ollama" : env.OPENAI_API_KEY || "";

  return { provider, model, baseUrl, apiKey, global, profiles };
}

let cached: ReturnType<typeof resolveAIConfig> | null = null;
export function aiConfig() {
  if (!cached) cached = resolveAIConfig();
  return cached;
}
