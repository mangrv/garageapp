import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanIntake, needsClarification, normalizeReport, maxSafety, buildUserMessage, compareQuote, finalVerdict, shopRange, suggestTitle,
  InvalidReportError, MECHANIC_PROMPT,
} from "./mechanic-report.ts";
import { screenSafety } from "./mechanic-safety.ts";
import { SAMPLE_REPORT } from "./mechanic-sample.ts";

const cause = (o: Record<string, unknown> = {}) => ({
  name: "Alternator", likelihood: "high", why: "", howToConfirm: "",
  partsCostLow: 150, partsCostHigh: 300, laborHoursLow: 1, laborHoursHigh: 1.5,
  diyDifficulty: 3, diyTime: "", tools: [], diyNotes: "", safetyCritical: false, ...o,
});

test("intake: validation, quote-only cases, chips, clarification", () => {
  assert.deepEqual(cleanIntake({ description: "hi" }), { error: "description_required" });
  assert.deepEqual(cleanIntake({ kind: "quote" }), { error: "quote_details_required" });
  const q = cleanIntake({ kind: "quote", shopSaid: "New alternator", quote: "$620", symptoms: ["noise", "bogus"], codes: "p0562" }) as any;
  assert.equal(q.kind, "quote");
  assert.equal(q.quote, 620);
  assert.deepEqual(q.symptoms, ["noise"]);
  assert.equal(q.codes, "P0562");
  assert.equal(needsClarification(cleanIntake({ description: "makes a weird sound" }) as any), "too_vague");
  assert.equal(needsClarification(cleanIntake({ description: "makes a weird sound", symptoms: ["noise"] }) as any), null);
  assert.equal(needsClarification(cleanIntake({ description: "squeals for a few minutes after a cold start every morning" }) as any), null);
  assert.ok(suggestTitle(cleanIntake({ description: "x".repeat(200) }) as any).length <= 80);
});

test("normalizeReport rejects unusable output instead of showing it", () => {
  assert.throws(() => normalizeReport({ causes: [cause()] }), InvalidReportError);            // no safety level
  assert.throws(() => normalizeReport({ safety: { level: "caution" }, causes: [] }), InvalidReportError);
  assert.equal(normalizeReport({ offTopic: true }).offTopic, true);
  const more = normalizeReport({ safety: { level: "unknown" }, causes: [], needsMoreInfo: ["What do you hear?"] });
  assert.equal(more.causes.length, 0, "a 'tell me more' report is valid");
});

test("never promises the vehicle is safe to drive", () => {
  const r = normalizeReport({ safety: { level: "caution", message: "It is safe to drive gently to a shop, but don't wait." }, causes: [cause({ diyNotes: "The car is safe to drive for now." })] });
  assert.doesNotMatch(JSON.stringify(r), /safe to drive/i);
  assert.match(r.safety.message, /you can usually drive it gently/);
});

test("normalizeReport: safety, difficulty floor, quote fields, banned words", () => {
  const r = normalizeReport({
    safety: { level: "ok", message: "fine" },
    summary: "Classic upsell by the shop.",
    causes: [cause({ name: "Brake pads", safetyCritical: true, diyDifficulty: 1 }), cause({ likelihood: "certain" })],
    quoteCheck: { matchedCauses: [0, 0, 9], verdict: "ripoff", justification: "nope", explanation: "This is a scam." },
  });
  assert.equal(r.safety.level, "caution", "old 'ok' maps to none, then a likely safety-critical cause lifts it");
  assert.equal(r.causes[0].diyDifficulty, 3);
  assert.equal(r.causes[1].likelihood, "medium");
  assert.deepEqual(r.quoteCheck!.matchedCauses, [0]);
  assert.equal(r.quoteCheck!.verdict, "unclear");
  assert.equal(r.quoteCheck!.justification, "insufficient_evidence");
  assert.doesNotMatch(r.summary + r.quoteCheck!.explanation, /upsell|scam/i);
});

test("maxSafety: rules can only raise the level", () => {
  assert.equal(maxSafety("none", "stop"), "stop");
  assert.equal(maxSafety("stop", "caution"), "stop");
  assert.equal(maxSafety("none", "caution"), "caution");
  assert.equal(maxSafety("unknown", null), "unknown");
  assert.equal(maxSafety("none", "unknown" as any), "unknown");
});

test("safety screen: English and Spanish stop/caution rules, no false alarm on common words", () => {
  assert.equal(screenSafety("check engine light is flashing and it shakes").level, "stop");
  assert.equal(screenSafety("La luz de check engine está parpadeando").level, "stop");
  assert.equal(screenSafety("temperature gauge climbing into the red").level, "stop");
  assert.equal(screenSafety("brake pedal goes to the floor").level, "stop");
  assert.equal(screenSafety("grinding metal noise when I brake").level, "stop");
  assert.equal(screenSafety("el pedal del freno se va al fondo").level, "stop");
  assert.equal(screenSafety("strong gas smell in the garage").level, "stop");
  assert.equal(screenSafety("sale humo del cofre").level, "stop");
  assert.equal(screenSafety("red oil light came on").level, "stop");
  assert.equal(screenSafety("Loud grinding metal noise every time I press the brakes.").level, "stop");
  assert.equal(screenSafety("There is a puddle of brake fluid near the front wheel").level, "stop");
  assert.equal(screenSafety("There is a bulge on the sidewall of my front tire.").level, "stop");
  assert.equal(screenSafety("ABS light is on").level, "caution");
  assert.equal(screenSafety("battery light flickers at night").level, "caution");
  assert.equal(screenSafety("engine misfire at idle").level, null, "'misfire' is not 'fire'");
  assert.equal(screenSafety("the squeal won't stop after warm up").level, null);
  assert.equal(screenSafety("oil pressure sender is leaking a little").level, null);
  assert.equal(screenSafety("AC blows warm air").level, null);
  const s = screenSafety("brakes grind and there is smoke from the hood");
  assert.deepEqual(s.matched.sort(), ["brake_failure", "fuel_fire"]);
  assert.match(s.message!.es, /grúa/);
});

test("user message carries vehicle, history, chips, codes and follow-up answers", () => {
  const m = buildUserMessage(
    { label: "2005 Ford Mustang GT", assetType: "vehicle", mileage: 126004, transmission: "manual", recentService: [{ title: "Serpentine belt", date: "2026-10-01", mileage: 125500 }] },
    cleanIntake({ description: "squeal on cold start", symptoms: ["noise"], timing: ["cold"], codes: "P0420" }) as any,
    [{ question: "Is it worse when wet?", answer: "yes" }],
    "es",
  );
  for (const s of ["126,004 miles", "manual transmission", "Serpentine belt (2026-10-01, 125,500 mi)", "a noise", "when cold", "P0420", "Q: Is it worse when wet? A: yes", "Spanish"]) assert.ok(m.includes(s), s);
});

test("pricing math and verdict (carried over from the evaluated prototype)", () => {
  const a = cause() as any;
  assert.deepEqual(shopRange(a, 140), { low: 310, high: 660 });
  assert.equal(compareQuote(620, [a], 140)!.band, "reasonable");
  assert.equal(compareQuote(1500, [a], 140)!.band, "very_high");
  assert.equal(finalVerdict("high", compareQuote(620, [a], 140), [a], 620), "reasonable");
  assert.equal(finalVerdict("reasonable", compareQuote(1500, [a], 140), [a], 1500), "unclear");
});

test("prompt and sample stay consistent with the contract", () => {
  assert.match(MECHANIC_PROMPT, /"none" \| "caution" \| "stop" \| "unknown"/);
  assert.match(MECHANIC_PROMPT, /justification/);
  assert.match(MECHANIC_PROMPT, /Never say or imply the vehicle is "safe to drive"/);
  const again = normalizeReport(JSON.parse(JSON.stringify(SAMPLE_REPORT)));
  assert.equal(again.causes.length, SAMPLE_REPORT.causes.length);
});
