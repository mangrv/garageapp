// GarageMeet AI client. Every model call names its feature and who it is for, so the
// central config (lib/ai-config.ts) and fair-use gate (lib/ai-gate.ts) apply everywhere.
import { prisma } from "@/lib/prisma";
import { aiConfig, type AIFeature } from "@/lib/ai-config";
import { NextResponse } from "next/server";
import { AIGate, AIUnavailableError, aiUnavailablePayload } from "@/lib/ai-gate";

export { AIUnavailableError, aiUnavailablePayload } from "@/lib/ai-gate";
export type { AIFeature } from "@/lib/ai-config";

export type GarageAIMessage = {
  role: "system" | "user" | "assistant";
  content: any;
};

export type GarageAIOptions = {
  /** Which feature is calling; selects tokens, temperature, thinking, timeout and limits. */
  feature: AIFeature;
  /** Signed-in user the call is for (limits + AI on/off setting). */
  userId?: string | null;
  /** Fallback identity for anonymous calls (e.g. "public-car-page"). */
  anonKey?: string;
  system?: string;
  prompt?: string;
  messages?: GarageAIMessage[];
  signal?: AbortSignal;
  /** Ask the model server for strict JSON output (OpenAI-compatible response_format). */
  json?: boolean;
};

// One gate per server process (survives dev hot reloads).
const g = globalThis as unknown as { __garageAIGate?: AIGate };
const gate = (g.__garageAIGate ??= new AIGate(() => aiConfig().global, (f) => aiConfig().profiles[f]));

// Users who turned AI off in Settings (User.aiModel === "disabled"), cached briefly.
const enabledCache = new Map<string, { enabled: boolean; at: number }>();
async function userAIEnabled(userId: string) {
  const hit = enabledCache.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.enabled;
  const u = await (prisma.user as any).findUnique({ where: { id: userId }, select: { aiModel: true } });
  const enabled = u?.aiModel !== "disabled";
  enabledCache.set(userId, { enabled, at: Date.now() });
  return enabled;
}
export function forgetUserAISetting(userId: string) {
  enabledCache.delete(userId);
}

/** Model/endpoint currently in use (for analytics labels and diagnostics). */
export function getGarageAIConfig() {
  const { provider, model, baseUrl } = aiConfig();
  return { provider, model, baseUrl };
}

function normalizeMessages(options: GarageAIOptions): GarageAIMessage[] {
  const messages = options.messages ? [...options.messages] : [];
  if (options.prompt) messages.push({ role: "user", content: options.prompt });
  if (options.system) messages.unshift({ role: "system", content: options.system });
  return messages;
}

export async function callGarageAIText(options: GarageAIOptions): Promise<string> {
  const config = aiConfig();
  const profile = config.profiles[options.feature];
  if (!config.apiKey) throw new Error("GarageMeet AI provider is missing an API key");

  if (options.userId && !(await userAIEnabled(options.userId))) {
    throw new AIUnavailableError("ai_disabled", 0, options.feature);
  }
  const actor = options.userId ? `u:${options.userId}` : `anon:${options.anonKey ?? "unknown"}`;

  return gate.run(options.feature, actor, async () => {
    const timeout = AbortSignal.timeout(profile.timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const endpoint = config.baseUrl.replace(/\/$/, "") + "/chat/completions";
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        temperature: profile.temperature,
        max_tokens: profile.maxTokens,
        stream: false,
        messages: normalizeMessages(options),
        ...(profile.think ? {} : { reasoning_effort: "none" }),
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal,
    });
    const data = await upstream.json().catch(() => null);
    if (!upstream.ok) throw new Error(data?.error?.message || `GarageMeet AI error: ${upstream.status}`);
    return data?.choices?.[0]?.message?.content || "";
  });
}

export async function callGarageAIStream(options: GarageAIOptions): Promise<ReadableStream<Uint8Array>> {
  const text = await callGarageAIText(options);
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
}

type VisionOptions = Omit<GarageAIOptions, "prompt" | "messages">;

export async function callGarageAIVisionText(prompt: string, mediaType: string, base64Data: string, options: VisionOptions) {
  if (mediaType === "application/pdf") {
    throw new Error("Local GarageMeet AI receipt parsing currently supports image receipts. Convert PDF receipts to an image before scanning.");
  }
  return callGarageAIText({
    ...options,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: `data:${mediaType};base64,${base64Data}` } },
        ],
      },
    ],
  });
}

export function parseJsonObjectFromModelText<T = any>(rawText: string): T {
  const text = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("No JSON object in AI response");
  return JSON.parse(match[0]) as T;
}

export function parseJsonArrayFromModelText<T = any>(rawText: string): T[] {
  const text = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) throw new Error("No JSON array in AI response");
  return JSON.parse(match[0]) as T[];
}

export async function callGarageAIJsonObject<T = any>(options: GarageAIOptions): Promise<T> {
  const text = await callGarageAIText({
    ...options,
    system: ["Return only valid JSON. Do not include markdown or extra prose.", options.system].filter(Boolean).join("\n"),
  });
  return parseJsonObjectFromModelText<T>(text);
}

export async function callGarageAIJsonArray<T = any>(options: GarageAIOptions): Promise<T[]> {
  const text = await callGarageAIText({
    ...options,
    system: ["Return only a valid JSON array. Do not include markdown or extra prose.", options.system].filter(Boolean).join("\n"),
  });
  return parseJsonArrayFromModelText<T>(text);
}

export async function callGarageAIVisionJsonObject<T = any>(prompt: string, mediaType: string, base64Data: string, options: VisionOptions): Promise<T> {
  const text = await callGarageAIVisionText(prompt, mediaType, base64Data, {
    ...options,
    system: ["Return only valid JSON. Do not include markdown or extra prose.", options.system].filter(Boolean).join("\n"),
  });
  return parseJsonObjectFromModelText<T>(text);
}

/** Next.js JSON response for "rate limited / busy / AI turned off", or null for any other error. */
export function aiUnavailableResponse(err: unknown, lang: "en" | "es" = "en") {
  const p = aiUnavailablePayload(err, lang);
  if (!p) return null;
  return NextResponse.json(p.body, { status: p.status, headers: { "Retry-After": String(p.retryAfter || 60) } });
}
