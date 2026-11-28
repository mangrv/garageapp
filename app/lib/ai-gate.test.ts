import test from "node:test";
import assert from "node:assert/strict";
import { AIGate, AIUnavailableError, aiUnavailablePayload } from "./ai-gate.ts";
import { resolveAIConfig, DEFAULT_PROFILES, MAX_TIMEOUT_MS } from "./ai-config.ts";

const profile = (perHour: number) => () => ({ ...DEFAULT_PROFILES.assistant, perHour });
const limits = (o: Partial<{ maxConcurrent: number; maxQueued: number; queueWaitMs: number; perUserConcurrent: number }> = {}) =>
  () => ({ maxConcurrent: 2, maxQueued: 6, queueWaitMs: 1000, perUserConcurrent: 2, ...o });
const deferred = () => { let resolve!: () => void; const p = new Promise<void>((r) => (resolve = r)); return { p, resolve }; };
const reason = (e: unknown) => (e as AIUnavailableError).reason;

test("hourly limit per user and feature, resets after an hour", async () => {
  let now = 0;
  const gate = new AIGate(limits(), profile(2), () => now);
  await gate.run("assistant", "u:a", async () => 1);
  await gate.run("assistant", "u:a", async () => 1);
  await assert.rejects(gate.run("assistant", "u:a", async () => 1), (e) => reason(e) === "rate_limited");
  await gate.run("assistant", "u:b", async () => 1);       // other users unaffected
  await gate.run("forecast", "u:a", async () => 1);        // other features unaffected
  now += 60 * 60 * 1000 + 1;
  await gate.run("assistant", "u:a", async () => 1);       // window rolled over
});

test("global concurrency queues, then reports busy when the queue is full", async () => {
  const gate = new AIGate(limits({ maxConcurrent: 1, maxQueued: 1, perUserConcurrent: 5 }), profile(100));
  const d = deferred();
  const order: string[] = [];
  const first = gate.run("assistant", "u:1", async () => { await d.p; order.push("first"); });
  const second = gate.run("assistant", "u:2", async () => { order.push("second"); });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(gate.stats(), { running: 1, waiting: 1 });
  await assert.rejects(gate.run("assistant", "u:3", async () => 0), (e) => reason(e) === "busy");
  d.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["first", "second"]);
  assert.deepEqual(gate.stats(), { running: 0, waiting: 0 });
});

test("queued call gives up as busy after the wait limit", async () => {
  const gate = new AIGate(limits({ maxConcurrent: 1, queueWaitMs: 20, perUserConcurrent: 5 }), profile(100));
  const d = deferred();
  const first = gate.run("assistant", "u:1", () => d.p);
  await assert.rejects(gate.run("assistant", "u:2", async () => 0), (e) => reason(e) === "busy");
  d.resolve();
  await first;
  assert.deepEqual(gate.stats(), { running: 0, waiting: 0 });
});

test("one user cannot hold more than perUserConcurrent slots", async () => {
  const gate = new AIGate(limits({ maxConcurrent: 5, perUserConcurrent: 1 }), profile(100));
  const d = deferred();
  const first = gate.run("assistant", "u:1", () => d.p);
  await assert.rejects(gate.run("forecast", "u:1", async () => 0), (e) => reason(e) === "busy");
  await gate.run("assistant", "u:2", async () => 0);
  d.resolve();
  await first;
  await gate.run("assistant", "u:1", async () => 0);
});

test("a failing call releases its slot", async () => {
  const gate = new AIGate(limits({ maxConcurrent: 1 }), profile(100));
  await assert.rejects(gate.run("assistant", "u:1", async () => { throw new Error("model down"); }), /model down/);
  assert.deepEqual(gate.stats(), { running: 0, waiting: 0 });
  assert.equal(await gate.run("assistant", "u:1", async () => 7), 7);
});

test("payload maps reasons to HTTP status and friendly text", () => {
  const p = aiUnavailablePayload(new AIUnavailableError("rate_limited", 125, "assistant"))!;
  assert.equal(p.status, 429);
  assert.match(p.body.error, /about 3 minutes/);
  assert.equal(aiUnavailablePayload(new AIUnavailableError("busy", 30, "assistant"))!.status, 503);
  assert.equal(aiUnavailablePayload(new AIUnavailableError("ai_disabled", 0, "assistant"))!.status, 403);
  assert.equal(aiUnavailablePayload(new Error("other")), null);
  assert.match(aiUnavailablePayload(new AIUnavailableError("busy", 30, "assistant"), "es")!.body.error, /ocupada/);
});

test("config: defaults, env overrides and safety caps", () => {
  const d = resolveAIConfig({});
  assert.equal(d.model, "qwen3.8:27b");
  assert.equal(d.profiles.assistant.perHour, 40);
  assert.ok(Object.values(d.profiles).every((p) => p.timeoutMs < 100_000), "all under Cloudflare's 100 s");
  const o = resolveAIConfig({
    GARAGEMEET_AI_MODEL: "ollama:qwen9:70b",
    GARAGEMEET_AI_LIMITS: JSON.stringify({ global: { maxConcurrent: 3 }, features: { assistant: { perHour: 15, timeoutMs: 500_000, think: false } } }),
  });
  assert.equal(o.model, "qwen9:70b");
  assert.equal(o.global.maxConcurrent, 3);
  assert.equal(o.profiles.assistant.perHour, 15);
  assert.equal(o.profiles.assistant.think, false);
  assert.equal(o.profiles.assistant.timeoutMs, MAX_TIMEOUT_MS);
  assert.equal(o.profiles.forecast.perHour, DEFAULT_PROFILES.forecast.perHour);
  assert.equal(resolveAIConfig({ GARAGEMEET_AI_LIMITS: "{not json" }).profiles.assistant.perHour, 40);
});
